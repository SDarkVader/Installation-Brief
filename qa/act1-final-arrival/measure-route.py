"""Measure the candidate's actual guided camera path against the bundled fitted geometry."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from matplotlib import pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.lines import Line2D
from matplotlib.ticker import MultipleLocator


HEIGHTS = (.001, 2.1)
PORTAL_MIN = 1.300
EPS = 1e-8


def clip(vertices, bound, above):
    result = []
    for a, b in zip(vertices, vertices[1:] + vertices[:1]):
        in_a, in_b = (a[2] >= bound, b[2] >= bound) if above else (a[2] <= bound, b[2] <= bound)
        if in_a:
            result.append(a)
        if in_a != in_b:
            result.append(a + (b - a) * (bound - a[2]) / (b[2] - a[2]))
    return result


def planar_projection(tris, labels):
    lower, upper = tris[:, :, 2].min(axis=1), tris[:, :, 2].max(axis=1)
    included = (upper >= HEIGHTS[0]) & (lower <= HEIGHTS[1])
    complete = (lower >= HEIGHTS[0]) & (upper <= HEIGHTS[1])
    faces = [tris[complete, :, :2]]
    names = [labels[complete]]
    pieces, ids = [], []
    for tri, label in zip(tris[included & ~complete], labels[included & ~complete]):
        polygon = clip(clip(list(tri), HEIGHTS[0], True), HEIGHTS[1], False)
        pieces.extend([[polygon[0][:2], polygon[i][:2], polygon[i + 1][:2]] for i in range(1, len(polygon) - 1)])
        ids.extend([label] * max(0, len(polygon) - 2))
    if pieces:
        faces.append(np.asarray(pieces)); names.append(np.asarray(ids))
    return np.concatenate(faces, axis=0), np.concatenate(names)


def cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def containment(faces, point):
    side = cross(np.roll(faces, -1, axis=1) - faces, point - faces)
    area = np.abs(cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0]))
    return (area > EPS) & ((side.min(axis=1) >= -EPS) | (side.max(axis=1) <= EPS))


def limits(point, heading, obs, centroids, identities, names, floor):
    heading /= np.linalg.norm(heading)
    right = np.array([-heading[1], heading[0]])
    nearby = np.max(np.abs(centroids - point), axis=1) < 3.5
    tri, tri_names = obs[nearby], identities[nearby]
    offset = tri - point
    ahead = offset @ heading
    edges = np.roll(offset, -1, axis=1) - offset
    side = offset @ right
    side_end = np.roll(side, -1, axis=1)
    along_end = np.roll(ahead, -1, axis=1)
    straddles = (ahead * along_end <= 0) & (np.abs(ahead - along_end) > EPS)
    intersections = np.where(straddles, side + np.divide(ahead * (side_end - side), ahead - along_end,
                             out=np.zeros_like(ahead), where=straddles), np.nan)
    on_centre = np.flatnonzero(containment(tri, point))
    collision_names = sorted({names[tri_names[i]] for i in on_centre})
    if not collision_names and np.any(np.abs(intersections) <= EPS):
        collision_names = sorted({names[tri_names[i]] for i in np.where(np.abs(intersections) <= EPS)[0]})

    def hit(mask, default):
        best = np.where(mask, intersections, default).reshape(-1)
        idx = np.argmax(best) if default < 0 else np.argmin(best)
        value = best[idx]
        if not np.isfinite(value):
            return None
        return {'offsetM': float(value), 'name': names[tri_names[idx // 3]], 'edge': list(point + value * right)}

    left, right_hit = hit(intersections < -EPS, -np.inf), hit(intersections > EPS, np.inf)
    denom = np.sum(edges ** 2, axis=2)
    project = np.clip(np.divide(-np.sum(offset * edges, axis=2), denom,
                                out=np.zeros_like(denom), where=denom > EPS), 0, 1)
    distance = np.linalg.norm(offset + project[..., None] * edges, axis=2)
    nearest_index = np.argmin(distance)
    centre_diameter = 0 if collision_names else 2 * distance.reshape(-1)[nearest_index]
    width = None if collision_names or left is None or right_hit is None else right_hit['offsetM'] - left['offsetM']
    return {'left': left, 'right': right_hit, 'edgeWidthM': width, 'centredDiameterM': float(centre_diameter),
            'nearestObject': names[tri_names[nearest_index // 3]], 'intersections': collision_names,
            'floorSupport': bool(containment(floor, point).any())}


def plot(path, obs, names, ids, centre, summary):
    plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 11})
    fig, ax = plt.subplots(figsize=(10.1, 6.2), layout='constrained')
    fig.patch.set_facecolor('#f1f7fa'); ax.set_facecolor('#f1f7fa')
    route_line = centre[::2]
    chosen = [i for i, name in enumerate(names) if name.startswith(('Fitted section', 'Threshold', 'Skirting', 'Act1_Rear_Toe',
              'Act1_Public_Overguard', 'West rear', 'Rear threshold', 'Island • routed'))]
    selected = np.isin(ids, chosen)
    subset = obs[selected]
    ax.add_collection(PolyCollection(subset, facecolors='#91aab4', edgecolors='none', alpha=.34))
    ax.plot(*route_line.T, color='#057e91', linewidth=2.4, zorder=3)
    issues = np.asarray([row['point'] for row in summary['samples'] if row['intersections']])
    if len(issues):
        ax.scatter(*issues.T, c='#bf4943', s=14, zorder=5)
    unsupported = np.asarray([row['point'] for row in summary['samples'] if not row['floorSupport']])
    if len(unsupported):
        ax.scatter(*unsupported[::4].T, c='#9a6030', s=11, zorder=4)
    for row, label, colour, anchor in [(summary['portal'], 'Portal', '#0d4c67', (.28, -.12)),
              (summary['tightestTurn'], 'Turn', '#714f93', (.25, .26))]:
        if row is None or row['edgeWidthM'] is None:
            continue
        ax.plot(*np.asarray([row['left']['edge'], row['right']['edge']]).T, '-', color=colour, linewidth=2.4, zorder=5)
        point = row['point']
        ax.annotate(f"{label} · {row['edgeWidthM']:.3f} m", point, (point[0] + anchor[0], point[1] + anchor[1]),
                    arrowprops={'arrowstyle': '-', 'color': colour}, color=colour, fontsize=11, weight='bold', zorder=6)
    ax.set(xlim=(1, 4.45), ylim=(8.42, 4.94), aspect='equal', xlabel='Study X (m)', ylabel='Study Y (m)')
    for axis in (ax.xaxis, ax.yaxis): axis.set_major_locator(MultipleLocator(.5))
    ax.grid(alpha=.18, color='#456a76')
    ax.set_title('ANT-021 · Guided arrival clearance', loc='left', pad=17, weight='bold', color='#203947')
    legend = [Line2D([0], [0], color='#057e91', linewidth=2, label='Timed app camera path'),
              Line2D([0], [0], marker='.', color='#9a6030', linestyle='none', label='Floor outside model')]
    if len(issues):
        legend.append(Line2D([0], [0], marker='.', color='#bf4943', linestyle='none', label='Projected contact'))
    ax.legend(handles=legend, loc='lower right', bbox_to_anchor=(1, .05), frameon=True, framealpha=.96)
    ax.text(.02, .015, 'Modelled edges 1 mm–2.10 m above floor. Dimensions in metres.', transform=ax.transAxes,
            fontsize=8, color='#395563', bbox={'facecolor': '#f1f7fa', 'edgecolor': 'none', 'alpha': .9})
    fig.savefig(path, dpi=165)
    plt.close(fig)


def run(prefix, output):
    metadata = json.loads(prefix.with_suffix('.json').read_text())
    tris = np.fromfile(prefix.with_suffix('.bin'), dtype='<f4').astype(float).reshape(-1, 3, 3)
    parts = metadata['parts']
    names = [part['name'] for part in parts]
    ids = np.empty(len(tris), dtype=np.int32)
    for i, part in enumerate(parts):
        ids[part['first']:part['first'] + part['triangles']] = i
    ground_ids = [i for i, name in enumerate(names) if name.startswith('Fitted floor')]
    assert ground_ids, 'Fitted room floor is a required input'
    floor_tri = np.isin(ids, ground_ids)
    floor = tris[floor_tri, :, :2]
    obs, obs_ids = planar_projection(tris[~floor_tri], ids[~floor_tri])
    centroids = obs.mean(axis=1)
    # Native jamb centres identify the portal plane independently of the camera path.
    jamb = [tris[ids == names.index(f'Threshold jamb {side}'), :, :2].reshape(-1, 2) for side in ('-1', '1')]
    jamb_centre = [(poly.min(axis=0) + poly.max(axis=0)) / 2 for poly in jamb]
    across = jamb_centre[1] - jamb_centre[0]
    normal = np.array([across[1], -across[0]]) / np.linalg.norm(across)
    portal_centre = sum(jamb_centre) / 2
    samples = []
    for row in metadata['samples']:
        position, tangent = row['position'], row['tangent']
        point, heading = np.array([position[0], -position[2]]), np.array([tangent[0], -tangent[2]])
        measures = limits(point, heading, obs, centroids, obs_ids, names, floor)
        samples.append({'seconds': row['seconds'], 'point': list(point), 'progress': row['progress'],
                        'metersFromPortalPlane': float((point - portal_centre) @ normal), **measures})
    centre = np.asarray([row['point'] for row in samples]);
    before, after = next((a, b) for a, b in zip(samples, samples[1:])
                         if a['metersFromPortalPlane'] <= 0 < b['metersFromPortalPlane'])
    fraction = -before['metersFromPortalPlane'] / (after['metersFromPortalPlane'] - before['metersFromPortalPlane'])
    portal_point = np.asarray(before['point']) + fraction * (np.asarray(after['point']) - before['point'])
    portal_seconds = before['seconds'] + fraction * (after['seconds'] - before['seconds'])
    portal = {'seconds': portal_seconds, 'point': list(portal_point), 'metersFromPortalPlane': 0,
              'axis': 'Original jamb plane across the route crossing', **limits(portal_point, normal.copy(), obs, centroids, obs_ids, names, floor)}
    end_of_jamb = max(float(np.max((poly - portal_centre) @ normal)) for poly in jamb)
    gap_rows = [r for r in samples if r['edgeWidthM'] is not None and r['metersFromPortalPlane'] > end_of_jamb]
    supported_inside = [r for r in samples if r['metersFromPortalPlane'] >= 0 and r['floorSupport']]
    turn = min(gap_rows, key=lambda r: r['edgeWidthM'], default=None)
    closest_supported = min(supported_inside, key=lambda r: r['centredDiameterM'], default=None)
    collisions = [r for r in samples if r['intersections']]
    output.mkdir(parents=True, exist_ok=True)
    report = {'sourceModelSHA256': metadata['modelSha256'], 'appSourceSHA256': metadata['appSha256'],
              'guidedRouteSHA256': metadata['guidedRouteSha256'],
              'durationSeconds': metadata['durationSeconds'], 'routeLengthM': metadata['routeLengthM'],
              'method': 'Planes from exact native GLB triangles in the vertical obstacle band. The portal cut follows the jamb plane and the turn cuts run normal to the app camera path. Left offsets are negative and right offsets positive.',
              'heightBandM': HEIGHTS, 'portalMinimumM': PORTAL_MIN, 'postPortalTurnStartM': end_of_jamb,
              'projectedTriangles': len(obs), 'samplesMeasured': len(samples), 'portal': portal, 'tightestTurn': turn,
              'minimumCentredDiameterOnSupportedInterior': closest_supported, 'pathContacts': len(collisions),
              'contactObjects': sorted({name for row in collisions for name in row['intersections']}),
              'firstContact': collisions[0] if collisions else None,
              'unsupportedSamples': sum(not row['floorSupport'] for row in samples),
              'unsupportedInteriorSamples': sum(not row['floorSupport'] and row['metersFromPortalPlane'] >= 0 for row in samples),
              'samples': samples}
    failed = (collisions or report['unsupportedInteriorSamples'] or portal['edgeWidthM'] is None or turn is None or
              min(portal['edgeWidthM'], turn['edgeWidthM']) < PORTAL_MIN - 1e-5)
    report['digitalRouteStatus'] = 'FAIL' if failed else 'PASS'
    plot(output / 'arrival-signed-plan.png', obs, names, obs_ids, centre, report)
    path = output / 'signed-route.json'
    path.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({key: value for key, value in report.items() if key != 'samples'}, indent=2))
    with path.open('rb') as stream:
        print('Receipt SHA-256', hashlib.file_digest(stream, 'sha256').hexdigest())


parser = argparse.ArgumentParser()
parser.add_argument('--input-prefix', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
run(args.input_prefix, args.output)
