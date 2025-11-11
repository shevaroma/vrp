def generate_penalties_block(cfg):
    if not cfg.penalties:
        return ""
    return """
    # Penalties / optional visits
    _penalties = cfg.get('penalties') if isinstance(cfg, dict) else getattr(cfg, 'penalties', None)
    if _penalties:
        for entry in _penalties:
            node = entry.get('node') if isinstance(entry, dict) else getattr(entry, 'node', None)
            penalty = entry.get('penalty') if isinstance(entry, dict) else getattr(entry, 'penalty', None)
            if node is None or penalty is None:
                continue
            penalty_value = int(penalty)
            if penalty_value <= 0:
                continue
            index = manager.NodeToIndex(node)
            routing.AddDisjunction([index], penalty_value)
    """
