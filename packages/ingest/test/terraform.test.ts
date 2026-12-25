import { describe, it, expect } from 'vitest'
import { literal, parseHcl } from '../src/hcl'
import { terraformDetector } from '../src/detectors/terraform'
import { RESOURCE_RULES } from '../src/terraform-rules'
import { getComponentTypeDef } from '@artimus/aal-spec'

const detect = (text: string) => terraformDetector.detect([{ path: 'infra/main.tf', text }])
const edges = (d: ReturnType<typeof detect>) =>
  d.connections.map((c) => `${c.fromKey.split('#')[1]}->${c.toKey.split('#')[1]}:${c.type}`).sort()

describe('parseHcl', () => {
  it('finds blocks, nested attribute paths, literals, and references', () => {
    const blocks = parseHcl(`# comment with aws_s3_bucket.fake
resource "aws_lb_listener" "web" {
  load_balancer_arn = aws_lb.web.arn // trailing comment
  port              = 80
  internal          = false
  name              = "web-\${var.env}"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
  tags = {
    owner = "x"
    ref   = aws_s3_bucket.logs.id
  }
}

/* block comment
resource "aws_instance" "ghost" {}
*/
data "aws_ami" "x" {
  most_recent = true
}
`)
    expect(blocks.map((b) => `${b.kind}:${b.labels.join('.')}`)).toEqual(['resource:aws_lb_listener.web', 'data:aws_ami.x'])
    const attrs = Object.fromEntries(blocks[0]!.attributes.map((a) => [a.path, a]))
    expect(attrs.load_balancer_arn!.references).toEqual(['aws_lb.web'])
    expect(attrs['default_action.target_group_arn']!.references).toEqual(['aws_lb_target_group.web'])
    expect(attrs.tags!.references).toEqual(['aws_s3_bucket.logs'])
    expect(attrs['default_action.target_group_arn']!.line).toBe(9)
    expect(literal(attrs.port)).toBe(80)
    expect(literal(attrs.internal)).toBe(false)
    expect(literal(attrs.name)).toBeUndefined() // interpolated: not a literal
    expect(blocks[0]!.line).toBe(2)
  })

  it('skips heredoc bodies but keeps their references, and ignores braces inside strings', () => {
    const [block] = parseHcl(`resource "aws_lambda_function" "fn" {
  description = "uses { and } in text"
  policy = <<-EOT
    {"Resource": "\${aws_sqs_queue.jobs.arn}"}
  EOT
  timeout = 5
}
`)
    const attrs = Object.fromEntries(block!.attributes.map((a) => [a.path, a]))
    expect(attrs.policy!.references).toEqual(['aws_sqs_queue.jobs'])
    expect(literal(attrs.timeout)).toBe(5)
  })
})

describe('terraformDetector', () => {
  it('maps resources, skips infrastructure-only ones, and reports modules', () => {
    const d = detect(`module "vpc" {
  source = "terraform-aws-modules/vpc/aws"
}
resource "aws_iam_role" "r" {}
resource "aws_security_group" "sg" {
  vpc_id = module.vpc.vpc_id
}
resource "aws_db_instance" "orders" {
  engine = "postgres"
  vpc_security_group_ids = [aws_security_group.sg.id]
}
resource "aws_elasticache_replication_group" "sessions" {
  num_cache_clusters = 3
}
`)
    expect(d.components.map((c) => `${c.name}:${c.type}:${c.replicas ?? '-'}`).sort()).toEqual([
      'orders:relational_database:-',
      'sessions:cache:3',
    ])
    expect(d.notes.some((n) => n.includes('module "vpc"'))).toBe(true)
    expect(d.notes.some((n) => n.includes('ignored 2 infrastructure-only resource(s): aws_iam_role, aws_security_group'))).toBe(true)
  })

  it('connects runtime references but not configuration references', () => {
    const d = detect(`resource "aws_s3_bucket" "code" {}
resource "aws_dynamodb_table" "orders" {}
resource "aws_sqs_queue" "jobs" {}
resource "aws_lambda_function" "api" {
  s3_bucket = aws_s3_bucket.code.id
  environment {
    variables = {
      TABLE = aws_dynamodb_table.orders.name
      QUEUE = aws_sqs_queue.jobs.url
    }
  }
}
`)
    expect(edges(d)).toEqual(['aws_lambda_function.api->aws_dynamodb_table.orders:synchronous', 'aws_lambda_function.api->aws_sqs_queue.jobs:asynchronous'])
  })

  it('resolves glue: ALB → listener → target group ← attachment → ASG, and API integrations', () => {
    const d = detect(`resource "aws_lb" "web" {
  internal = false
}
resource "aws_lb_target_group" "web" {}
resource "aws_lb_listener" "web" {
  load_balancer_arn = aws_lb.web.arn
  default_action {
    target_group_arn = aws_lb_target_group.web.arn
  }
}
resource "aws_autoscaling_group" "web" {
  desired_capacity = 4
}
resource "aws_autoscaling_attachment" "web" {
  autoscaling_group_name = aws_autoscaling_group.web.id
  lb_target_group_arn    = aws_lb_target_group.web.arn
}
resource "aws_apigatewayv2_api" "http" {}
resource "aws_lambda_function" "hello" {}
resource "aws_apigatewayv2_integration" "hello" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_uri  = aws_lambda_function.hello.invoke_arn
}
resource "aws_sns_topic" "orders" {}
resource "aws_sqs_queue" "emails" {}
resource "aws_sns_topic_subscription" "emails" {
  topic_arn = aws_sns_topic.orders.arn
  endpoint  = aws_sqs_queue.emails.arn
}
`)
    expect(edges(d)).toEqual([
      'aws_apigatewayv2_api.http->aws_lambda_function.hello:synchronous',
      'aws_lb.web->aws_autoscaling_group.web:synchronous',
      'aws_sns_topic.orders->aws_sqs_queue.emails:asynchronous',
    ])
    const asg = d.components.find((c) => c.key.endsWith('aws_autoscaling_group.web'))!
    expect(asg).toMatchObject({ replicas: 4, name: 'web-autoscaling-group' })
    expect(d.components.find((c) => c.key.endsWith('aws_lb.web'))).toMatchObject({ public: true, name: 'web-lb' })
  })

  it('treats internal load balancers as not public', () => {
    const d = detect('resource "aws_lb" "internal" {\n  internal = true\n}\n')
    expect(d.components[0]!.public).toBe(false)
  })

  it('only maps to catalogue types', () => {
    for (const [resource, rule] of Object.entries(RESOURCE_RULES)) expect(getComponentTypeDef(rule.type), resource).toBeDefined()
  })
})
