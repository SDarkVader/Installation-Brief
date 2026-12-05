const image = (file, alt) => ({src: './assets/trust/' + file, alt});
const source = {
  core: 'https://www.ncei.noaa.gov/pub/data/paleo/icecore/antarctica/epica_domec/edc3deuttemp2007.txt',
  seaIce: 'https://www.nasa.gov/centers-and-facilities/goddard/arctic-sea-ice-6th-lowest-on-record-antarctic-sees-record-low-growth/',
  endurance: 'https://nla.gov.au/nla.pic-an23478504',
  caird: 'https://www.canterburymuseum.com/explore/latest-news/researchers-use-museum-logbook-to-chart-extraordinary-voyage-of-endurance-lifeboat',
  pineIsland: 'https://science.nasa.gov/earth/earth-observatory/glacial-aftershock-spawns-antarctic-iceberg-89638/',
};
const coreCredit = 'J. Jouzel et al. · EPICA / NOAA World Data Center for Paleoclimatology';
const pineIslandCredit = 'NASA Earth Observatory / Jesse Allen, using USGS Landsat 8 data';
const pineIslandRights = 'https://earthobservatory.nasa.gov/image-use-policy';

export const TRUST_SHOW_RECORDS = Object.freeze({
  'dome-c-upper': {
    id: 'dome-c-upper', bay: 'A', kind: 'DATA GRAPHIC', title: 'Dome C ice core · upper interval',
    date: '26 Nov 2007 dataset revision', credit: coreCredit, sourceUrl: source.core,
    caption: 'Dome C · deuterium sampled in bags 13–35 · EPICA / NOAA',
    note: 'Depth 6.60–18.70 m at sample bag tops. The date is the published dataset revision.',
    image: image('dome-c-upper.svg', 'Plot of 23 measured deuterium samples against 6.60 to 18.70 metres of core depth.'),
  },
  'dome-c-deeper': {
    id: 'dome-c-deeper', bay: 'A', kind: 'DATA GRAPHIC', title: 'Dome C ice core · deeper interval',
    date: '26 Nov 2007 dataset revision', credit: coreCredit, sourceUrl: source.core,
    caption: 'Dome C · deuterium sampled in bags 130–152 · EPICA / NOAA',
    note: 'Depth 70.95–83.05 m. Both intervals share the same depth and isotope units.',
    image: image('dome-c-deeper.svg', 'Plot of 23 measured deuterium samples against 70.95 to 83.05 metres of core depth.'),
  },
  'annual-sea-ice-extent': {
    id: 'annual-sea-ice-extent', bay: 'B', kind: 'DATA GRAPHIC', title: 'Antarctic annual sea-ice maxima',
    date: '1981–2010 mean and 10 Sep 2023 maximum', credit: 'NASA / NSIDC', sourceUrl: source.seaIce,
    caption: 'Antarctic sea-ice extent · 18.71 vs 16.96 million km² · NASA / NSIDC',
    note: 'The 2023 maximum was 16.96 million km². The 1981–2010 mean maximum was 18.71 million km². These measurements describe area.',
    values: {unit: 'million km²', reference: 18.71, observed: 16.96, referencePeriod: '1981–2010', observedDate: '2023-09-10'},
    image: image('extent.jpg', 'Two zero-based bars compare 18.71 million square kilometres with 16.96 million.'),
  },
  'endurance-in-the-pack': {
    id: 'endurance-in-the-pack', bay: 'C', kind: 'ILLUSTRATIVE DIAGRAM + ARCHIVE CATALOGUE', title: 'Endurance in the pack',
    date: '1915', credit: 'Frank Hurley · National Library of Australia', sourceUrl: source.endurance,
    caption: 'Illustrative diagram · Endurance in the Weddell Sea, 1915 · NLA catalogue',
    note: 'The diagram is an original interpretation. The linked catalogue identifies Frank Hurley’s 1915 photograph.',
    rightsUrl: 'https://commons.wikimedia.org/wiki/File:Endurance_trapped_in_pack_ice.jpg',
    image: image('endurance-context-illustrative.svg', 'Illustrative diagram of Endurance held between plates of pack ice.'),
  },
  'base-a-radio-request': {
    id: 'base-a-radio-request', bay: 'C', kind: 'ARCHIVE CATALOGUE', title: 'A resupply request from Base A',
    date: '1957', credit: 'Base A general assistant · UK Antarctic Heritage Trust',
    sourceUrl: 'https://ukaht.org/latest-news/port-lockroy-team-blog-14/',
    caption: 'A radio request for provisions · Port Lockroy, 1957 · UKAHT',
    rights: 'Document image available at the Trust source.',
    image: null,
  },
  'nimrod-survey-map': {
    id: 'nimrod-survey-map', bay: 'D', kind: 'ARCHIVE MAP', title: 'Survey routes of the Nimrod expedition',
    date: '1909 publication · 1907–09 expedition', credit: 'Royal Geographical Society · Library of Congress, LCCN 2002624045',
    sourceUrl: 'https://www.loc.gov/item/2002624045/', rights: 'Public-domain historic map',
    rightsUrl: 'https://www.loc.gov/resource/g9801s.ct000808/',
    caption: 'Nimrod survey routes · map published 1909 · RGS / Library of Congress',
    image: image('archive-loc-nimrod-map.jpg', 'The 1909 map shows expedition routes in southern Victoria Land and the Ross Sea.'),
  },
  'stonington-under-ice': {
    id: 'stonington-under-ice', bay: 'D', kind: 'ARCHIVE CATALOGUE', title: 'A specimen beneath the Stonington ice-foot',
    date: '14 May 1947 collection', credit: 'Natural History Museum, London · accession 1972.423a',
    sourceUrl: 'https://data.nhm.ac.uk/object/3e257bea-02ba-4964-a101-14b2aa105ceb',
    caption: 'Stonington specimen collected beneath shore ice · 14 May 1947 · NHM London',
    image: null,
  },
  'james-caird-launch': {
    id: 'james-caird-launch', bay: 'E', kind: 'ARCHIVE PHOTOGRAPH', title: 'Launching the James Caird',
    date: '24 Apr 1916', credit: 'Frank Hurley · Canterbury Museum 19XX.2.268', sourceUrl: source.caird,
    rights: 'No known copyright restrictions per Canterbury Museum.',
    caption: 'Launching the James Caird · Elephant Island, 24 Apr 1916 · Frank Hurley',
    note: 'The photograph shows a historical launch. The moving ice relief is a separate illustrative reconstruction.',
    image: image('archive-james-caird-1916.jpg', 'Crew with the James Caird lifeboat among the ice by Elephant Island.'),
  },
  'pine-island-before': {
    id: 'pine-island-before', bay: 'F', kind: 'SATELLITE OBSERVATION', title: 'Pine Island Glacier before separation',
    date: '24 Jan 2017', credit: pineIslandCredit, sourceUrl: source.pineIsland, rightsUrl: pineIslandRights,
    caption: 'Pine Island Glacier before separation · 24 Jan 2017 · NASA / USGS',
    note: 'This Landsat 8 image and the 26 January observation use the same view coordinates.',
    image: image('archive-pine-island-2017-01-24.jpg', 'Landsat 8 view of the Pine Island ice shelf on 24 January 2017.'),
  },
  'pine-island-after': {
    id: 'pine-island-after', bay: 'F', kind: 'SATELLITE OBSERVATION', title: 'Pine Island Glacier after separation',
    date: '26 Jan 2017', credit: pineIslandCredit, sourceUrl: source.pineIsland, rightsUrl: pineIslandRights,
    caption: 'Separated iceberg at Pine Island Glacier · 26 Jan 2017 · NASA / USGS',
    note: 'The paired images document a calving event over two days. A climate trend requires observations across a longer interval.',
    image: image('archive-pine-island-2017-01-26.jpg', 'The separated iceberg in the matched Landsat 8 view on 26 January 2017.'),
  },
  'adelie-observation': {
    id: 'adelie-observation', bay: 'G', kind: 'FIELD FOOTAGE STILL', title: 'An Adélie penguin on the ice',
    date: '2012', credit: 'Lauren Farmer · still extracted from field footage',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Ad%C3%A9lie_penguin_(Pygoscelis_adeliae)_in_Antarctica.webm',
    rights: 'CC BY 3.0', rightsUrl: 'https://creativecommons.org/licenses/by/3.0/',
    caption: 'An Adélie penguin on the ice · 2012 · Lauren Farmer / CC BY 3.0',
    image: image('adelie.jpg', 'A single Adélie penguin observed in Antarctica.'),
  },
  'port-lockroy-midge': {
    id: 'port-lockroy-midge', bay: 'G', kind: 'BIODIVERSITY RECORD', title: 'An Antarctic midge recorded at Port Lockroy',
    date: '27 May 1905', credit: 'W. Block / Australian Antarctic Data Centre · GBIF occurrence 1653499568',
    sourceUrl: 'https://www.gbif.org/occurrence/1653499568',
    rights: 'CC BY 4.0', rightsUrl: 'https://creativecommons.org/licenses/by/4.0/',
    caption: 'Antarctic midge recorded at Port Lockroy · 27 May 1905 · AADC / GBIF',
    image: null,
  },
  'ronne-darlington': {
    id: 'ronne-darlington', bay: 'H', kind: 'ARCHIVE PHOTOGRAPH', title: 'Edith Ronne and Jennie Darlington',
    date: '1947–48 wintering expedition · exposure date unrecorded',
    credit: 'Ronne Antarctic Research Expedition · published by UK Antarctic Heritage Trust',
    sourceUrl: 'https://ukaht.org/latest-news/port-lockroy-blog-13-women-in-antarctica-a-timeline-of-herstory/',
    rights: 'Public domain, as recorded by UK Antarctic Heritage Trust.',
    caption: 'Edith Ronne and Jennie Darlington · 1947–48 expedition · UKAHT',
    note: 'The date identifies the wintering expedition. The source leaves the exposure date and place unspecified.',
    image: image('trust-ronne-darlington.jpg', 'Edith Ronne and Jennie Darlington wearing parkas with a dog.'),
  },
  'marsden-oral-history': {
    id: 'marsden-oral-history', bay: 'H', kind: 'ORAL HISTORY CATALOGUE', title: 'Neil Marsden remembers surveying at Stonington',
    date: '1964–68 service · 29 Oct 2011 interview',
    credit: 'Neil Marsden and Christopher Eldon Lee · British Antarctic Oral History Project',
    sourceUrl: 'https://basclub.org/oral-history/index/ad6-24-1-144/',
    rights: 'Copyright NERC–BAS. Listen or read at the source.',
    caption: 'Neil Marsden recalls British Base E · interview, 29 Oct 2011 · BAS',
    image: null,
  },
});

export const TRUST_SHOW_ZONES = Object.freeze({
  A: ['dome-c-upper', 'dome-c-deeper'],
  B: ['annual-sea-ice-extent'],
  C: ['endurance-in-the-pack', 'base-a-radio-request'],
  D: ['nimrod-survey-map', 'stonington-under-ice'],
  E: ['james-caird-launch'],
  F: ['pine-island-before', 'pine-island-after'],
  G: ['adelie-observation', 'port-lockroy-midge'],
  H: ['ronne-darlington', 'marsden-oral-history'],
});

export const TRUST_SHOW_FEATURED = Object.freeze(['annual-sea-ice-extent', 'james-caird-launch']);
export const TRUST_SHOW_OPENING = Object.freeze([
  ...TRUST_SHOW_FEATURED,
  'dome-c-upper', 'endurance-in-the-pack', 'nimrod-survey-map',
  'pine-island-before', 'adelie-observation', 'ronne-darlington',
]);

function withOpeningContext(featured) {
  const featuredBays = new Set(featured.map(id => TRUST_SHOW_RECORDS[id].bay));
  const remaining = TRUST_SHOW_OPENING.filter(id => !featuredBays.has(TRUST_SHOW_RECORDS[id].bay));
  return [...featured, ...remaining];
}

export const TRUST_SHOW_BEATS = Object.freeze([
  {
    phase: 'Orientation', start: 0, kind: 'ARCHIVE AND DATA',
    caption: '1916 expedition photograph · 2023 sea-ice measurement · eight readings of one coast.',
    recordIds: TRUST_SHOW_OPENING,
  },
  {
    phase: 'Exploration', start: 180, kind: 'ARCHIVE AND FIELD OBSERVATION',
    caption: 'A survey map traces a route. A field camera records one animal at the ice edge.',
    recordIds: withOpeningContext(['nimrod-survey-map', 'adelie-observation']),
  },
  {
    phase: 'Interconnection', start: 540, kind: 'MEASURED COMPARISON',
    caption: 'Compare seasonal sea-ice area with two observations of a single glacier edge.',
    recordIds: withOpeningContext(['annual-sea-ice-extent', 'pine-island-before', 'pine-island-after']),
  },
  {
    phase: 'Reflection', start: 960, kind: 'FUTURE REFLECTION',
    caption: 'What should the next observers record to understand how Antarctica is changing?',
    recordIds: withOpeningContext(['ronne-darlington', 'pine-island-after']),
  },
]);

export const TRUST_SCENIC_LABEL = 'ILLUSTRATIVE COASTLINE';
