"""Plot the same true orthographic mesh cut at rest and during the Act 1 cue."""

from pathlib import Path
import json

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.collections import LineCollection
from matplotlib.lines import Line2D
from matplotlib.ticker import MultipleLocator


HERE = Path(__file__).resolve().parent
section = json.loads((HERE / 'act1-orthographic-section.json').read_text())
x = section['axes']['sectionX']
z_ref = section['axes']['depthOriginWorldZ']
water = section['water']['waterDatum']
target = section['target']
rest, released = section['rest'], section['released']
cell = target['id']
colours = {
    'ink': '#142736', 'body': '#334d5c', 'faint': '#a5b2b8', 'paper': '#f4f8f9',
    'cliff': '#6b7780', 'ice': '#467185', 'water': '#216783', 'water_fill': '#e4f2f7',
    'rest': '#9a4d20', 'released': '#b32639', 'border': '#bdcdd3', 'grid': '#d8e3e7',
}


def section_collection(records, colour, width, order, style='solid'):
    lines = [[(z - z_ref, y) for z, y in record['points']] for record in records]
    return LineCollection(lines, linewidths=width, colors=colour, linestyles=style, zorder=order)


def axis_style(ax, xlim, ylim, interval):
    ax.set_xlim(*xlim)
    ax.set_ylim(*ylim)
    ax.set_facecolor('white')
    ax.set_aspect('equal', adjustable='box')
    ax.xaxis.set_major_locator(MultipleLocator(interval))
    ax.yaxis.set_major_locator(MultipleLocator(interval))
    ax.grid(color=colours['grid'], linewidth=.65)
    ax.set_axisbelow(True)
    ax.tick_params(length=3, width=.75, labelsize=8, colors=colours['body'])
    for spine in ax.spines.values():
        spine.set_color(colours['border'])


def draw_full(ax, state, name, time, accent):
    axis_style(ax, (-.02, .35), (.67, 1.26), .05)
    ax.axhspan(.67, water, facecolor=colours['water_fill'], alpha=.70, linewidth=0, zorder=0)
    ax.axhline(water, color=colours['water'], lw=1, linestyle=(0, (4, 3)), zorder=2)
    ax.add_collection(section_collection(section['original'], colours['cliff'], .75, 3, 'dashed'))
    ax.add_collection(section_collection((line for line in state['segments'] if line['id'] != cell), colours['ice'], .9, 4))
    ax.add_collection(section_collection((line for line in state['segments'] if line['id'] == cell), accent, 2.5, 6))
    ax.set_title(f'{time}  |  {name}', loc='left', fontsize=11.5, fontweight='semibold', color=colours['ink'], pad=9)
    ax.set_xlabel('Depth from cliff back (m)  →  audience', fontsize=8.5, color=colours['body'])
    ax.set_ylabel('Elevation above floor (m)', fontsize=8.5, color=colours['body'])
    ax.annotate(f'{cell}\nY = {state["yMax"]:.3f} m', (state['zMax'] - z_ref, state['yMax']),
                xytext=(.234, state['yMax'] + (.026 if name == 'Intact' else .018)), color=accent, fontsize=8.2,
                arrowprops={'arrowstyle': '-', 'color': accent, 'lw': .9}, va='center', zorder=8)
    ax.text(.231, water + .010, 'Fixed water datum\nY = 0.860 m', fontsize=8.1, color=colours['water'], va='bottom')


fig = plt.figure(figsize=(14, 9), facecolor=colours['paper'])
fig.text(.06, .944, 'ACT 1   /   BAY E ICE RELIEF', fontsize=10, color=colours['water'], fontweight='bold')
fig.text(.06, .892, 'Orthographic section through E-08-06', fontsize=26, color=colours['ink'], fontweight='semibold')
fig.text(.06, .857, f'Fixed cut at world X {x:.6f} m  •  True triangle intersections  •  Equal horizontal and vertical scale',
         fontsize=10, color=colours['body'])
grid = fig.add_gridspec(1, 3, width_ratios=[1, 1, .79], left=.06, right=.94, top=.797, bottom=.196, wspace=.39)
left = fig.add_subplot(grid[0, 0]); middle = fig.add_subplot(grid[0, 1]); detail = fig.add_subplot(grid[0, 2]);
draw_full(left, rest, 'Intact', '02:08.0', colours['rest'])
draw_full(middle, released, 'Release 2 of 3', '02:15.2', colours['released'])

centre_depth = (rest['zMin'] + rest['zMax']) / 2 - z_ref
axis_style(detail, (centre_depth - .033, centre_depth + .058), (1.100, 1.204), .02)
detail.set_title('Same cut · local overlay', loc='left', fontsize=11.5, fontweight='semibold', color=colours['ink'], pad=9)
for one, key in [(rest, 'rest'), (released, 'released')]:
    selected = [line for line in one['segments'] if line['id'] == cell]
    detail.add_collection(section_collection(selected, colours[key], 2.5, 5))
    top = one['yMax']
    point = (one['zMax'] - z_ref, top)
    detail.scatter(*point, s=13, color=colours[key], zorder=7)
    detail.plot([point[0], centre_depth + .038], [top, top], color=colours[key], lw=.7, linestyle='--')
detail.annotate('', xy=(centre_depth + .038, released['yMax']), xytext=(centre_depth + .038, rest['yMax']),
                arrowprops={'arrowstyle': '<->', 'color': colours['ink'], 'lw': 1.2})
detail.text(centre_depth + .017, (rest['yMax'] + released['yMax']) / 2,
            f'{abs(target["actualTopDisplacementM"]) * 1000:.0f} mm\ntravel', ha='center', va='center',
            fontsize=8.4, color=colours['ink'])
detail.set_xlabel('Depth (m)', fontsize=8.5, color=colours['body'])
detail.set_ylabel('Elevation (m)', fontsize=8.5, color=colours['body'])
below = target['minimumReleasedClearanceAboveWaterM']
fig.text(.676, .285, f'Only E-08-06 moves.\nThe lowest point remains {below * 1000:.0f} mm\nabove the fixed water datum.',
         fontsize=9.2, color=colours['body'], va='top', linespacing=1.5)

legend = [Line2D([], [], color=colours['cliff'], linestyle='--', lw=1.1, label='Native cliff section'),
          Line2D([], [], color=colours['ice'], lw=1.1, label='Fixed runtime ice cells'),
          Line2D([], [], color=colours['rest'], lw=2, label='Target at rest'),
          Line2D([], [], color=colours['released'], lw=2, label='Target during release'),
          Line2D([], [], color=colours['water'], linestyle='--', lw=1.1, label='Fixed water datum')]
fig.legend(handles=legend, bbox_to_anchor=(.06, .131), loc='center left', frameon=False, ncol=5,
           fontsize=8.5, labelcolor=colours['body'], columnspacing=1.5, borderpad=0)
fig.text(.06, .065, f'ILLUSTRATIVE DIGITAL STUDY  •  Revision {section["appRevision"][:7]}  •  Native GLB {section["modelSha256"][:12]}',
         fontsize=8.2, color=colours['body'], fontweight='medium')

output_path = HERE / 'ACT1-Orthographic-Section-E-08-06.png'
fig.savefig(output_path, dpi=170, facecolor=fig.get_facecolor())
print(output_path)
