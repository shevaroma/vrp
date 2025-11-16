def generate_distance_block(cfg):
    metric = getattr(cfg.distance_metric, "value", cfg.distance_metric)
    if metric == "matrix":
        # Expect cfg.distance_matrix to be a square matrix matching locations
        return "dist_matrix = cfg['distance_matrix']"

    return """
# Compute Euclidean distance matrix
import math

def euclidean_distance(a, b):
    return int(math.hypot(a['x'] - b['x'], a['y'] - b['y']))

n = len(locations)
dist_matrix = [[euclidean_distance(a, b) for b in locations] for a in locations]
"""
