import { mountViewSplitter } from './view-splitter.mjs';

const stage = document.getElementById('viewport');
const rail = document.getElementById('control-rail');
if (stage && rail) mountViewSplitter(document.getElementById('app'), stage, rail);
