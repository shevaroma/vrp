def generate_logging_block(cfg):
    if not cfg.solver_options.log_search:
        return ""
    return """
    # Enable solver search logging
    search_parameters.log_search = True
    """
