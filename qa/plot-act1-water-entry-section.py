"""Draw equal-scale Act 1 sections from the fitted model and water-entry receipt."""

from hashlib import sha256
import json
from pathlib import Path
import struct

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.collections import LineCollection
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle
from matplotlib.ticker import FormatStrFormatter, MultipleLocator
import numpy as np


HERE = Path(__file__).resolve().parent
DIST = HERE.parent / 'dist'
RECEIPT = json.loads((HERE / 'act1-water-entry-exact.json').read_text())
TARGET = HERE / 'act1-water-entry-section'
PALETTE = {
    'paper': '#f1f6f7', 'ink': '#172f3c', 'secondary': '#3d5665', 'grid': '#dbe6ea',
    'frame': '#adc0c9', 'native': '#687984', 'water': '#286ea0', 'wet': '#e0f1f7',
    'dry_cap': '#b35524', 'wet_cap': '#005d60', 'focus': '#526c7e',
}


def exact_native_cliff():
    model = b''.join((DIST / name).read_bytes() for name in ('ant021-model.00.bin', 'ant021-model.01.bin'))
    assert sha256(model).hexdigest() == RECEIPT['assets']['modelSha256']
    (json_length,) = struct.unpack_from('<I', model, 12)
    gltf = json.loads(model[20:20 + json_length])
    binary_offset = 28 + json_length

    def read_attribute(attribute_index):
        accessor = gltf['accessors'][attribute_index]
        view = gltf['bufferViews'][accessor['bufferView']]
        assert 'byteStride' not in view and 'sparse' not in accessor
        dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[accessor['componentType']]
        width = {'SCALAR': 1, 'VEC3': 3}[accessor['type']]
        offset = binary_offset + view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return np.frombuffer(model, dtype=dtype, offset=offset, count=accessor['count'] * width)

    index, node = next((i, node) for i, node in enumerate(gltf['nodes'])
                       if node.get('name') == 'Act1_Stationary_Ice_Cliff')
    assert index in gltf['scenes'][gltf.get('scene', 0)]['nodes']
    assert not any(transform in node for transform in ('matrix', 'translation', 'rotation', 'scale'))
    primitive, = gltf['meshes'][node['mesh']]['primitives']
    vertices = read_attribute(primitive['attributes']['POSITION']).reshape(-1, 3).astype(np.float64)
    return vertices[read_attribute(primitive['indices']).reshape(-1, 3)]


def cut_native_cliff(triangles, x):
    cut = triangles[(triangles[:, :, 0].min(axis=1) < x) & (triangles[:, :, 0].max(axis=1) >= x)]
    lines = []
    for triangle in cut:
        hits = []
        for a, b in zip(triangle, np.roll(triangle, -1, axis=0)):
            if (a[0] < x) == (b[0] < x):
                continue
            point = a + (b - a) * ((x - a[0]) / (b[0] - a[0]))
            hits.append((point[2], point[1]))
        if len(hits) == 2:
            lines.append(hits)
    assert lines
    return lines


def section_lines(yz):
    return [[(z, y) for y, z in segment] for segment in yz]


def axes(ax, zlim, ylim, major, format_string):
    ax.set(xlim=zlim, ylim=ylim, facecolor='white')
    ax.set_aspect('equal', adjustable='box')
    for coordinate in (ax.xaxis, ax.yaxis):
        coordinate.set_major_locator(MultipleLocator(major))
        coordinate.set_major_formatter(FormatStrFormatter(format_string))
    ax.set_axisbelow(True)
    ax.grid(color=PALETTE['grid'], linewidth=.65)
    ax.tick_params(length=3, width=.75, labelsize=8.5, colors=PALETTE['secondary'])
    for spine in ax.spines.values():
        spine.set_color(PALETTE['frame'])


def add_lines(ax, lines, key, width, order, linestyle='solid'):
    ax.add_collection(LineCollection(lines, colors=PALETTE[key], lw=width, zorder=order, linestyles=linestyle))


def stamp(second):
    return f'{int(second // 60):02}:{second % 60:06.3f}'


def centre_z(section):
    values = [z for segment in section['dryYZ'] for _, z in segment]
    return (max(values) + min(values)) / 2


def detail_limits(section):
    centre = centre_z(section)
    return (centre - .052, centre + .052), (.820, .910)


def draw_section(ax, release, native, *, detail, hold_only=False):
    section = release['section']
    zlim, ylim = detail_limits(section) if detail else ((-7.19, -6.86), (.80, 1.25))
    axes(ax, zlim, ylim, .02 if detail else .10, '%.2f' if detail else '%.1f')
    datum = RECEIPT['waterDatumM']
    ax.axhspan(ylim[0], datum, color=PALETTE['wet'], alpha=.78, zorder=0)
    ax.axhline(datum, color=PALETTE['water'], linewidth=.85, linestyle='--', zorder=2)
    add_lines(ax, native, 'native', .9, 3)
    add_lines(ax, section_lines(section['waterYZ']), 'water', 1.7 if detail else 1.3, 4)
    if not hold_only:
        add_lines(ax, section_lines(section['dryYZ']), 'dry_cap', 2.2 if detail else 1.6, 5)
    add_lines(ax, section_lines(section['holdYZ']), 'wet_cap', 2.35 if detail else 1.7, 6)
    if not detail:
        zlim, ylim = detail_limits(section)
        ax.add_patch(Rectangle((zlim[0], ylim[0]), zlim[1] - zlim[0], ylim[1] - ylim[0],
                               fill=False, edgecolor=PALETTE['focus'], linewidth=1, linestyle=':', zorder=7))


def show_dimension(ax, section, low, high, label):
    z = centre_z(section) + .032
    ax.annotate('', xy=(z, low), xytext=(z, high), zorder=8,
                arrowprops={'arrowstyle': '<->', 'color': PALETTE['ink'], 'lw': 1.05, 'shrinkA': 0, 'shrinkB': 0})
    ax.text(z + .003, (high + low) / 2, label, color=PALETTE['ink'], va='center', fontsize=8.4,
            bbox={'fc': 'white', 'ec': 'none', 'alpha': .85, 'pad': 1.2}, zorder=9)


def line_legend():
    return [Line2D([], [], color=PALETTE['native'], lw=1.3, label='Native cliff mesh'),
            Line2D([], [], color=PALETTE['dry_cap'], lw=2.2, label='Dry cap contour'),
            Line2D([], [], color=PALETTE['wet_cap'], lw=2.2, label='Submerged cap contour'),
            Line2D([], [], color=PALETTE['water'], lw=1.5, label='Sampled water surface'),
            Line2D([], [], color=PALETTE['water'], lw=.85, linestyle='--', label='Nominal datum outside the sampled cut')]


def draw_sheet(native_by_id):
    figure = plt.figure(figsize=(15, 9.4), facecolor=PALETTE['paper'])
    figure.text(.065, .956, 'ANT-021   /   ACT 1   /   BAY E', color=PALETTE['water'], fontsize=11, weight='bold')
    figure.text(.065, .914, 'Three ice caps crossing the waterline', color=PALETTE['ink'], fontsize=26, weight='semibold')
    figure.text(.065, .876, 'Illustrative orthographic sections through the native cliff, each cap and the fitted water mesh. Equal Y/Z scale within each plot.',
                color=PALETTE['secondary'], fontsize=10)
    grid = figure.add_gridspec(2, 3, left=.082, right=.96, bottom=.192, top=.775,
                               height_ratios=(1.06, .94), hspace=.39, wspace=.26)

    for index, release in enumerate(RECEIPT['releases']):
        section = release['section']
        native = native_by_id[release['id']]
        overview = figure.add_subplot(grid[0, index])
        close = figure.add_subplot(grid[1, index])
        draw_section(overview, release, native, detail=False)
        draw_section(close, release, native, detail=True)
        dry_time = stamp(release['onsetSecond'])
        hold_time = stamp(release['onsetSecond'] + 1.5)
        overview.set_title(f'{release["id"]}   /   X {section["x"]:.6f} m\nDry {dry_time}    Hold {hold_time}',
                           color=PALETTE['ink'], fontsize=10, weight='semibold', loc='left', pad=9)
        close.set_title('Inset at the same cut', color=PALETTE['secondary'], fontsize=9, loc='left', pad=8)
        show_dimension(close, section, release['submergedY'][1], release['restY'][1], '48 mm')
        if index == 0:
            overview.set_ylabel('World Y (m)', fontsize=9, color=PALETTE['secondary'])
            close.set_ylabel('World Y (m)', fontsize=9, color=PALETTE['secondary'])
        close.set_xlabel('World Z (m)  →  visitor', fontsize=9, color=PALETTE['secondary'])

    figure.legend(handles=line_legend(), bbox_to_anchor=(.075, .123), loc='center left', frameon=False,
                  ncol=5, fontsize=8.6, labelcolor=PALETTE['secondary'], columnspacing=1.35, borderpad=0)
    figure.text(.075, .073, 'Rest Y 0.880–0.890 m     /     Water Y 0.860 m     /     Hold Y 0.832–0.842 m',
                fontsize=10, weight='semibold', color=PALETTE['ink'])
    figure.text(.075, .036, f'Exact native GLB {RECEIPT["assets"]["modelSha256"][:12]}  ·  Production mesh proof, 30 fps',
                fontsize=8.5, color=PALETTE['secondary'])
    figure.savefig(TARGET.with_suffix('.png'), dpi=180)
    figure.savefig(TARGET.with_suffix('.svg'), metadata={'Date': None})
    plt.close(figure)


def draw_middle_hold(native_by_id):
    release = RECEIPT['releases'][1]
    section = release['section']
    second = release['onsetSecond'] + 1.5
    frames = round(second * 30)
    figure = plt.figure(figsize=(9, 6.2), facecolor=PALETTE['paper'])
    figure.text(.075, .94, 'ACT 1   /   BAY E', color=PALETTE['water'], fontsize=10, weight='bold')
    figure.text(.075, .865, 'E-08-04 fully covered at hold', color=PALETTE['ink'], fontsize=22, weight='semibold')
    figure.text(.075, .809, f'Show {stamp(second)}  ·  Frame {frames} at 30 fps  ·  World X {section["x"]:.6f} m',
                color=PALETTE['secondary'], fontsize=10)
    ax = figure.add_axes((.075, .132, .59, .59))
    draw_section(ax, release, native_by_id[release['id']], detail=True, hold_only=True)
    show_dimension(ax, section, release['submergedY'][1], RECEIPT['waterDatumM'], '18 mm')
    ax.set_xlabel('World Z (m)  →  visitor', fontsize=9, color=PALETTE['secondary'])
    ax.set_ylabel('World Y (m)', fontsize=9, color=PALETTE['secondary'])
    figure.text(.70, .651, 'Measured elevations', fontsize=10, weight='semibold', color=PALETTE['ink'])
    figure.text(.70, .548, 'Water  0.860 m\nCap top  0.842 m\nCap bottom  0.832 m', fontsize=10,
                color=PALETTE['secondary'], linespacing=1.7, va='top')
    figure.text(.70, .314, 'Only E-08-04 moves.\nThe other 799 positions\nhold in the exact mesh check.',
                fontsize=8.8, color=PALETTE['secondary'], linespacing=1.5, va='top')
    figure.text(.075, .043, 'Orthographic mesh section  ·  True horizontal and vertical scale',
                fontsize=8.4, color=PALETTE['secondary'])
    figure.savefig(HERE / 'act1-water-entry-section.hold.png', dpi=180)
    plt.close(figure)


matplotlib.rcParams['svg.hashsalt'] = 'ant021-act1-water-entry'
cliff = exact_native_cliff()
native_by_id = {release['id']: cut_native_cliff(cliff, release['section']['x']) for release in RECEIPT['releases']}
draw_sheet(native_by_id)
draw_middle_hold(native_by_id)
