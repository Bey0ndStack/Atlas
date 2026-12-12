resource "aws_vpc" "main_vpc" {
  cidr_block = "10.0.0.0/16"
  tags       = { Name = "${var.name_prefix}-main_vpc" }
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main_vpc.id
  tags   = { Name = "${var.name_prefix}-igw" }
}

resource "aws_subnet" "private_a" {
  vpc_id            = aws_vpc.main_vpc.id
  cidr_block        = "10.0.10.0/24"
  availability_zone = "eu-west-1a"
  tags              = { Name = "${var.name_prefix}-private_a" }
}

resource "aws_subnet" "private_b" {
  vpc_id            = aws_vpc.main_vpc.id
  cidr_block        = "10.0.11.0/24"
  availability_zone = "eu-west-1b"
  tags              = { Name = "${var.name_prefix}-private_b" }
}

resource "aws_subnet" "public_a" {
  vpc_id            = aws_vpc.main_vpc.id
  cidr_block        = "10.0.0.0/24"
  availability_zone = "eu-west-1a"
  tags              = { Name = "${var.name_prefix}-public_a" }
}

resource "aws_subnet" "public_b" {
  vpc_id            = aws_vpc.main_vpc.id
  cidr_block        = "10.0.1.0/24"
  availability_zone = "eu-west-1b"
  tags              = { Name = "${var.name_prefix}-public_b" }
}

resource "aws_eip" "nat_a_eip" {
  domain = "vpc"
  tags   = { Name = "${var.name_prefix}-nat_a_eip" }
}

resource "aws_nat_gateway" "nat_a" {
  allocation_id = aws_eip.nat_a_eip.id
  subnet_id     = aws_subnet.public_a.id
  tags          = { Name = "${var.name_prefix}-nat_a" }

  depends_on = [aws_internet_gateway.igw]
}

resource "aws_eip" "nat_b_eip" {
  domain = "vpc"
  tags   = { Name = "${var.name_prefix}-nat_b_eip" }
}

resource "aws_nat_gateway" "nat_b" {
  allocation_id = aws_eip.nat_b_eip.id
  subnet_id     = aws_subnet.public_b.id
  tags          = { Name = "${var.name_prefix}-nat_b" }

  depends_on = [aws_internet_gateway.igw]
}

resource "aws_route_table" "private_rt_a" {
  vpc_id = aws_vpc.main_vpc.id
  tags   = { Name = "${var.name_prefix}-private_rt_a" }
}

resource "aws_route_table" "private_rt_b" {
  vpc_id = aws_vpc.main_vpc.id
  tags   = { Name = "${var.name_prefix}-private_rt_b" }
}

resource "aws_route_table" "public_rt" {
  vpc_id = aws_vpc.main_vpc.id
  tags   = { Name = "${var.name_prefix}-public_rt" }
}

resource "aws_route" "private_rt_a_nat" {
  route_table_id         = aws_route_table.private_rt_a.id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.nat_a.id
}

resource "aws_route" "private_rt_b_nat" {
  route_table_id         = aws_route_table.private_rt_b.id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.nat_b.id
}

resource "aws_route" "public_rt_igw" {
  route_table_id         = aws_route_table.public_rt.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.igw.id
}

resource "aws_route_table_association" "private_rt_a_assoc" {
  route_table_id = aws_route_table.private_rt_a.id
  subnet_id      = aws_subnet.private_a.id
}

resource "aws_route_table_association" "private_rt_b_assoc" {
  route_table_id = aws_route_table.private_rt_b.id
  subnet_id      = aws_subnet.private_b.id
}

resource "aws_route_table_association" "public_rt_a" {
  route_table_id = aws_route_table.public_rt.id
  subnet_id      = aws_subnet.public_a.id
}

resource "aws_route_table_association" "public_rt_b" {
  route_table_id = aws_route_table.public_rt.id
  subnet_id      = aws_subnet.public_b.id
}
