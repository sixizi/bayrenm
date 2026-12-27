import { makeStage } from './stage.js';
import { buildInside } from '../js/inside.js';
const E = 1.68, st = makeStage({ indoor: true, views: {
  home: { from: [16, E, -71.2], to: [15.4, 1.3, -80], fov: 75 }, home2: { from: [19.6, E, -77.6], to: [11.5, 1.35, -72.2], fov: 72 }, homeLocker: { from: [18.4, 1.55, -76.4], to: [21, 1.25, -78.4], fov: 60 },
  treat: { from: [16, E, -81.6], to: [13, 0.9, -86], fov: 78 }, shower: { from: [11.0, E, -81.7], to: [7.6, 1.2, -86], fov: 78 }, ice: { from: [21.1, E, -81.6], to: [24.4, 0.6, -84.6], fov: 78 },
} });
st.add(buildInside(st.ctx)); st.run();
