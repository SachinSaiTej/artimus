# Ingest fixtures

Trimmed copies of public infrastructure manifests, used by the ingest tests and
acceptance checks (each must render, validate with no errors, and simulate).
For the public ones, only the manifest files are kept; application code, Dockerfiles, and secrets
files are not. Fixtures are data: the ingester reads them and never executes
anything.

| Fixture | Source | Commit | License | Changes |
|---|---|---|---|---|
| `compose/nginx-flask-mysql` | [docker/awesome-compose](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/nginx-flask-mysql) | `2fee7d3` | CC0-1.0 | `compose.yaml` only |
| `compose/react-express-mongodb` | [docker/awesome-compose](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/react-express-mongodb) | `2fee7d3` | CC0-1.0 | `compose.yaml` only |
| `compose/wordpress-mysql` | [docker/awesome-compose](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/wordpress-mysql) | `2fee7d3` | CC0-1.0 | `compose.yaml` only; trailing whitespace removed. Contains the upstream *example* passwords; the ingester never copies environment values |
| `kubernetes/online-boutique` | [GoogleCloudPlatform/microservices-demo](https://github.com/GoogleCloudPlatform/microservices-demo/blob/097f332bca595d1fa12c1550cf993467bbf5dab3/release/kubernetes-manifests.yaml) `release/kubernetes-manifests.yaml` | `097f332` | Apache-2.0 (license header kept in the file) | Unmodified |
| `terraform/aws-asg` | [hashicorp-education/learn-terraform-aws-asg](https://github.com/hashicorp-education/learn-terraform-aws-asg/blob/e619fbb42e6b2d1f5bbe4253d0e2d91190b9f764/main.tf) `main.tf` | `e619fbb` | MPL-2.0 (SPDX header kept in the file) | `main.tf` only, unmodified |
| `code/shop` | Written for this project | — | — | Small Python + Java shop: HTTP, Kafka, two databases, mail. The password in it is made up |
| `code/jobs` | Written for this project | — | — | Small reporting service: an API, scheduled jobs, Celery beat, and a background loop |
