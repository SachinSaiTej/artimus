/**
 * Terraform resource type → AAL catalogue type. Resources not listed here are
 * infrastructure-only (IAM, security groups, VPCs, subnets, DNS records, …) and
 * are not components. Adding a mapping is one line.
 */
export interface ResourceRule {
  type: string
  /** Literal attribute holding the instance / replica count. */
  replicasFrom?: string[]
  /** Reachable by end users (internet-facing). */
  public?: boolean
}

export const RESOURCE_RULES: Readonly<Record<string, ResourceRule>> = {
  // AWS — edge, routing
  aws_lb: { type: 'load_balancer', public: true },
  aws_alb: { type: 'load_balancer', public: true },
  aws_elb: { type: 'load_balancer', public: true },
  aws_api_gateway_rest_api: { type: 'api_gateway', public: true },
  aws_apigatewayv2_api: { type: 'api_gateway', public: true },
  aws_cloudfront_distribution: { type: 'cdn', public: true },
  aws_wafv2_web_acl: { type: 'firewall' },
  // AWS — compute
  aws_instance: { type: 'service' },
  aws_autoscaling_group: { type: 'service', replicasFrom: ['desired_capacity', 'min_size'] },
  aws_ecs_service: { type: 'service', replicasFrom: ['desired_count'] },
  aws_lambda_function: { type: 'serverless_function' },
  aws_scheduler_schedule: { type: 'scheduler' },
  aws_cloudwatch_event_rule: { type: 'scheduler' },
  // AWS — data
  aws_db_instance: { type: 'relational_database' },
  aws_rds_cluster: { type: 'relational_database' },
  aws_dynamodb_table: { type: 'nosql_database' },
  aws_docdb_cluster: { type: 'nosql_database' },
  aws_elasticache_cluster: { type: 'cache', replicasFrom: ['num_cache_nodes'] },
  aws_elasticache_replication_group: { type: 'cache', replicasFrom: ['num_cache_clusters'] },
  aws_s3_bucket: { type: 'object_storage' },
  aws_opensearch_domain: { type: 'search_index' },
  aws_elasticsearch_domain: { type: 'search_index' },
  // AWS — messaging
  aws_sqs_queue: { type: 'message_queue' },
  aws_mq_broker: { type: 'message_queue' },
  aws_sns_topic: { type: 'event_stream' },
  aws_kinesis_stream: { type: 'event_stream' },
  aws_msk_cluster: { type: 'event_stream' },
  // GCP
  google_compute_url_map: { type: 'load_balancer', public: true },
  google_api_gateway_gateway: { type: 'api_gateway', public: true },
  google_compute_instance: { type: 'service' },
  google_compute_instance_group_manager: { type: 'service', replicasFrom: ['target_size'] },
  google_cloud_run_service: { type: 'service' },
  google_cloud_run_v2_service: { type: 'service' },
  google_cloudfunctions_function: { type: 'serverless_function' },
  google_cloudfunctions2_function: { type: 'serverless_function' },
  google_sql_database_instance: { type: 'relational_database' },
  google_redis_instance: { type: 'cache' },
  google_storage_bucket: { type: 'object_storage' },
  google_pubsub_topic: { type: 'event_stream' },
  google_bigtable_instance: { type: 'nosql_database' },
  google_firestore_database: { type: 'nosql_database' },
  google_cloud_scheduler_job: { type: 'scheduler' },
  // Azure
  azurerm_lb: { type: 'load_balancer', public: true },
  azurerm_application_gateway: { type: 'load_balancer', public: true },
  azurerm_api_management: { type: 'api_gateway', public: true },
  azurerm_cdn_frontdoor_profile: { type: 'cdn', public: true },
  azurerm_linux_web_app: { type: 'service' },
  azurerm_windows_web_app: { type: 'service' },
  azurerm_container_app: { type: 'service' },
  azurerm_linux_virtual_machine_scale_set: { type: 'service', replicasFrom: ['instances'] },
  azurerm_linux_function_app: { type: 'serverless_function' },
  azurerm_windows_function_app: { type: 'serverless_function' },
  azurerm_mssql_database: { type: 'relational_database' },
  azurerm_postgresql_flexible_server: { type: 'relational_database' },
  azurerm_mysql_flexible_server: { type: 'relational_database' },
  azurerm_cosmosdb_account: { type: 'nosql_database' },
  azurerm_redis_cache: { type: 'cache' },
  azurerm_storage_account: { type: 'object_storage' },
  azurerm_servicebus_queue: { type: 'message_queue' },
  azurerm_eventhub: { type: 'event_stream' },
}

/**
 * Attribute names whose references are configuration, not runtime calls
 * (networking, identity, encryption, deployment artifacts). Matched against the
 * last segment of the attribute path.
 */
export const NON_RUNTIME_ATTRIBUTES = new Set([
  'role', 'iam_instance_profile', 'execution_role_arn', 'task_role_arn', 'service_account',
  'security_groups', 'vpc_security_group_ids', 'security_group_ids', 'subnet_ids', 'subnets', 'subnet_id',
  'vpc_id', 'vpc_zone_identifier', 'network', 'subnetwork', 'kms_key_id', 'kms_master_key_id', 'kms_key_arn',
  'depends_on', 'tags', 'provider', 's3_bucket', 's3_key', 'source_code_hash', 'image_id',
  'launch_configuration', 'launch_template', 'log_group_name', 'target_group_arns', 'certificate_arn',
  'db_subnet_group_name', 'subnet_group_name', 'parameter_group_name', 'logging', 'bucket',
])

/**
 * Glue resources that wire two components together without being one. `from`
 * and `to` are attribute paths whose references are resolved (through aliases).
 */
export interface LinkRule {
  from: string[]
  to: string[]
  async?: boolean
}

export const LINK_RULES: Readonly<Record<string, LinkRule>> = {
  aws_lb_listener: { from: ['load_balancer_arn'], to: ['default_action.target_group_arn', 'default_action.forward.target_group.arn'] },
  aws_lb_listener_rule: { from: ['listener_arn'], to: ['action.target_group_arn'] },
  aws_alb_listener: { from: ['load_balancer_arn'], to: ['default_action.target_group_arn'] },
  aws_apigatewayv2_integration: { from: ['api_id'], to: ['integration_uri'] },
  aws_api_gateway_integration: { from: ['rest_api_id'], to: ['uri'] },
  aws_lambda_event_source_mapping: { from: ['event_source_arn'], to: ['function_name'], async: true },
  aws_sns_topic_subscription: { from: ['topic_arn'], to: ['endpoint'], async: true },
  aws_cloudwatch_event_target: { from: ['rule'], to: ['arn'], async: true },
  google_compute_backend_service: { from: [], to: ['backend.group'] },
  google_pubsub_subscription: { from: ['topic'], to: ['push_config.push_endpoint'], async: true },
}

/**
 * Glue resources that stand for the components behind them (target groups,
 * listeners, backend services). `targets` attribute paths resolve the alias;
 * `attach` lists other resources that add members to it.
 */
export const ALIAS_SOURCES: readonly { resource: string; alias: string; member: string }[] = [
  { resource: 'aws_autoscaling_attachment', alias: 'alb_target_group_arn', member: 'autoscaling_group_name' },
  { resource: 'aws_autoscaling_attachment', alias: 'lb_target_group_arn', member: 'autoscaling_group_name' },
  { resource: 'aws_lb_target_group_attachment', alias: 'target_group_arn', member: 'target_id' },
  { resource: 'aws_alb_target_group_attachment', alias: 'target_group_arn', member: 'target_id' },
  { resource: 'aws_lb_listener', alias: '@self', member: 'load_balancer_arn' },
]

/** Members that declare their own alias membership (e.g. an ASG listing target groups). */
export const SELF_ALIAS_ATTRIBUTES: readonly string[] = ['target_group_arns', 'load_balancer.target_group_arn']
