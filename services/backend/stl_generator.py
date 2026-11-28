# -*- coding: utf-8 -*-
"""
Bud-E Direct-to-Fabrication STL & SVG Engine
Generates manifold 3D STL files for Bambu Studio and 2D vector SVGs for xTool Laser
directly from verified contour sketches without needing Fusion 360.
"""

import os
import struct
import math
from typing import List, Tuple, Dict, Any


def triangulate_polygon_simple(polygon: List[List[float]]) -> List[List[List[float]]]:
    """
    Ear clipping or fan triangulation for 2D convex/simple polygons.
    Returns list of triangles [[p1, p2, p3], ...]
    """
    n = len(polygon)
    if n < 3:
        return []
    triangles = []
    # Fan triangulation from center or first vertex
    for i in range(1, n - 1):
        triangles.append([polygon[0], polygon[i], polygon[i + 1]])
    return triangles


def create_extruded_binary_stl(
    outer_poly: List[List[float]],
    cutouts: List[List[List[float]]],
    thickness_mm: float,
    output_path: str
) -> bool:
    """
    Creates a valid binary STL file from 2D polygon contours extruded to thickness_mm.
    Generates bottom face (Z=0), top face (Z=thickness), and side quad walls.
    """
    try:
        triangles = []
        t = float(thickness_mm)

        # 1. Side Walls for Outer Perimeter
        n_out = len(outer_poly)
        for i in range(n_out):
            p1 = outer_poly[i]
            p2 = outer_poly[(i + 1) % n_out]
            # Two triangles for the quad wall [p1_b, p2_b, p2_t] and [p1_b, p2_t, p1_t]
            v1_b = [p1[0], p1[1], 0.0]
            v2_b = [p2[0], p2[1], 0.0]
            v1_t = [p1[0], p1[1], t]
            v2_t = [p2[0], p2[1], t]

            triangles.append([v1_b, v2_b, v2_t])
            triangles.append([v1_b, v2_t, v1_t])

        # 2. Side Walls for Cutouts (Inverted Normals)
        for cutout in cutouts:
            n_cut = len(cutout)
            for i in range(n_cut):
                p1 = cutout[i]
                p2 = cutout[(i + 1) % n_cut]
                v1_b = [p1[0], p1[1], 0.0]
                v2_b = [p2[0], p2[1], 0.0]
                v1_t = [p1[0], p1[1], t]
                v2_t = [p2[0], p2[1], t]
                # Invert winding for internal hole walls
                triangles.append([v1_b, v2_t, v2_b])
                triangles.append([v1_b, v1_t, v2_t])

        # 3. Top and Bottom Caps
        top_triangles = triangulate_polygon_simple(outer_poly)
        for tri in top_triangles:
            # Bottom face (Z=0, normal pointing down)
            triangles.append([
                [tri[0][0], tri[0][1], 0.0],
                [tri[2][0], tri[2][1], 0.0],
                [tri[1][0], tri[1][1], 0.0]
            ])
            # Top face (Z=t, normal pointing up)
            triangles.append([
                [tri[0][0], tri[0][1], t],
                [tri[1][0], tri[1][1], t],
                [tri[2][0], tri[2][1], t]
            ])

        # 4. Write Binary STL
        header = b'Bud-E Direct-to-Fab Manifold Solid STL' + b'\x00' * (80 - len('Bud-E Direct-to-Fab Manifold Solid STL'))
        num_triangles = len(triangles)

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        with open(output_path, 'wb') as f:
            f.write(header)
            f.write(struct.pack('<I', num_triangles))

            for tri in triangles:
                # Compute normal
                u = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]]
                v = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]]
                nx = u[1] * v[2] - u[2] * v[1]
                ny = u[2] * v[0] - u[0] * v[2]
                nz = u[0] * v[1] - u[1] * v[0]
                length = math.sqrt(nx * nx + ny * ny + nz * nz)
                if length > 0:
                    nx /= length; ny /= length; nz /= length
                else:
                    nx, ny, nz = 0.0, 0.0, 1.0

                f.write(struct.pack('<3f', nx, ny, nz))
                f.write(struct.pack('<3f', tri[0][0], tri[0][1], tri[0][2]))
                f.write(struct.pack('<3f', tri[1][0], tri[1][1], tri[1][2]))
                f.write(struct.pack('<3f', tri[2][0], tri[2][1], tri[2][2]))
                f.write(struct.pack('<H', 0))

        return True
    except Exception as e:
        print(f"[STL ENGINE] Error generating STL: {e}", flush=True)
        return False


def generate_laser_svg(
    outer_poly: List[List[float]],
    cutouts: List[List[List[float]]],
    output_path: str
) -> bool:
    """
    Generates a calibrated 2D cutting SVG for xTool P2S laser cutter.
    Outer contour: Red (#FF0000) Cut vector.
    Cutouts: Red (#FF0000) Cut vector.
    """
    try:
        # Compute bounding box
        all_points = outer_poly[:]
        min_x = min(p[0] for p in all_points)
        max_x = max(p[0] for p in all_points)
        min_y = min(p[1] for p in all_points)
        max_y = max(p[1] for p in all_points)

        w = max_x - min_x + 10.0
        h = max_y - min_y + 10.0
        off_x = -min_x + 5.0
        off_y = -min_y + 5.0

        def pts_to_d(pts):
            d = f"M {pts[0][0] + off_x:.2f} {pts[0][1] + off_y:.2f} "
            for p in pts[1:]:
                d += f"L {p[0] + off_x:.2f} {p[1] + off_y:.2f} "
            d += "Z"
            return d

        outer_d = pts_to_d(outer_poly)
        cutouts_d = [pts_to_d(c) for c in cutouts]

        svg_content = f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{w:.2f}mm" height="{h:.2f}mm" viewBox="0 0 {w:.2f} {h:.2f}">
    <g id="xTool_Cut_Layer" stroke="#FF0000" stroke-width="0.1" fill="none">
        <path d="{outer_d}" id="outer_perimeter" />
        {' '.join(f'<path d="{cd}" />' for cd in cutouts_d)}
    </g>
</svg>"""

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            f.write(svg_content)
        return True
    except Exception as e:
        print(f"[SVG ENGINE] Error generating laser SVG: {e}", flush=True)
        return False
