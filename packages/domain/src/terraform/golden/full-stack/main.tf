module "network" {
  source      = "./modules/network"
  name_prefix = local.name_prefix
}

module "edge" {
  source      = "./modules/edge"
  name_prefix = local.name_prefix
  vpc_ids     = module.network.vpc_ids
  subnet_ids  = module.network.subnet_ids
}

module "compute" {
  source             = "./modules/compute"
  name_prefix        = local.name_prefix
  vpc_ids            = module.network.vpc_ids
  subnet_ids         = module.network.subnet_ids
  security_group_ids = module.edge.security_group_ids
}

module "data" {
  source             = "./modules/data"
  name_prefix        = local.name_prefix
  vpc_ids            = module.network.vpc_ids
  subnet_ids         = module.network.subnet_ids
  security_group_ids = module.edge.security_group_ids
}
