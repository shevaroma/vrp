def generate_primary_objective_comment(cfg):
    primary = getattr(cfg.objective, "primary", None)
    if not primary:
        return ""
    return f"# Primary objective: {primary}"
