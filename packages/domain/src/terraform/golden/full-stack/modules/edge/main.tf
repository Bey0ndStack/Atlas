resource "aws_security_group" "alb_sg" {
  description = "Public web traffic"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "${var.name_prefix}-alb_sg" }
}

resource "aws_security_group" "app_sg" {
  description = "App service"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "${var.name_prefix}-app_sg" }
}

resource "aws_security_group" "db_sg" {
  description = "Database"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "${var.name_prefix}-db_sg" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_sg_in_0" {
  security_group_id = aws_security_group.alb_sg.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
  tags              = { Name = "${var.name_prefix}-alb_sg_in_0" }
}

resource "aws_lb" "web_alb" {
  load_balancer_type = "application"
  internal           = false
  security_groups    = [aws_security_group.alb_sg.id]
  subnets            = [var.subnet_ids["public_a"], var.subnet_ids["public_b"]]
  tags               = { Name = "${var.name_prefix}-web_alb" }
}

resource "aws_lb_target_group" "alb_to_service" {
  port        = 8080
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "${var.name_prefix}-alb_to_service" }
}

resource "aws_lb_listener" "web_alb" {
  load_balancer_arn = aws_lb.web_alb.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.alb_to_service.arn
  }
}

resource "aws_vpc_security_group_egress_rule" "alb_to_service-alb_sg-app_sg-egress" {
  security_group_id            = aws_security_group.alb_sg.id
  referenced_security_group_id = aws_security_group.app_sg.id
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  tags                         = { Name = "${var.name_prefix}-alb_to_service-alb_sg-app_sg-egress" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_to_service-alb_sg-app_sg-ingress" {
  security_group_id            = aws_security_group.app_sg.id
  referenced_security_group_id = aws_security_group.alb_sg.id
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  tags                         = { Name = "${var.name_prefix}-alb_to_service-alb_sg-app_sg-ingress" }
}
