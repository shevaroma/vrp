def generate_logging_block(cfg):
    if not cfg.solver_options.log_search:
        return ""
    return """
    # Enable solver search logging (uncomment below if desired, TO_REMOVE in future)
    # search_params.log_search = True
    """
