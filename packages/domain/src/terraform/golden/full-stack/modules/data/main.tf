resource "aws_db_subnet_group" "app_db" {
  name       = "${var.name_prefix}-app-db"
  subnet_ids = [var.subnet_ids["private_a"], var.subnet_ids["private_b"]]
  tags       = { Name = "${var.name_prefix}-app_db" }
}

resource "aws_db_instance" "app_db" {
  identifier                  = "${var.name_prefix}-app-db"
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = "db.t4g.medium"
  allocated_storage           = 50
  multi_az                    = true
  storage_encrypted           = true
  publicly_accessible         = false
  backup_retention_period     = 7
  db_subnet_group_name        = aws_db_subnet_group.app_db.name
  vpc_security_group_ids      = [var.security_group_ids["db_sg"]]
  username                    = "dbadmin"
  manage_master_user_password = true
  final_snapshot_identifier   = "${var.name_prefix}-app-db-final"
  tags                        = { Name = "${var.name_prefix}-app_db" }
}
