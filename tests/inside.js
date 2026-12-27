// The interior alone. ?view=name as on every stage page; ?sheet=a,b,c,d shows several views at once.
import { makeStage } from './stage.js';
import { buildInside } from '../js/inside.js';
import { VIEWS } from './inside-views.js';
const others = [], q = new URLSearchParams(location.search), more = (q.get('with') || '').split(',').filter(Boolean), st = makeStage({ indoor: !more.length, views: VIEWS });
for (const n of more) { const part = (await import(`../js/${n}.js`))['build' + n[0].toUpperCase() + n.slice(1)](st.ctx); st.add(part); others.push(part); }          // ?with=bowl,shell: the neighbours
const t0 = performance.now(), part = st.add(buildInside(st.ctx)), ms = performance.now() - t0;
if (q.has('stats')) { for (const z of part.stats.zones) console.log(JSON.stringify(z)); console.log(`BUILD ${part.stats.ms.toFixed(0)} ms`); }
if (!q.has('sheet')) st.run();
else {
  const names = q.get('sheet').split(','), cols = names.length > 1 ? 2 : 1, rows = Math.ceil(names.length / cols), w = Math.floor(innerWidth / cols), h = Math.floor((innerHeight - 98) / rows), r = st.renderer, c = st.camera; r.setScissorTest(true); r.info.autoReset = false; let n = 0;
  r.setAnimationLoop(() => { names.forEach((name, i) => { const v = VIEWS[name], x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h; c.position.set(...v.from); c.fov = v.fov || 65; c.aspect = w / h; c.updateProjectionMatrix(); c.lookAt(...v.to); st.ctx.state.playerPos.copy(c.position); for (let k = 0; k < 20; k++) part.update(0.1, st.ctx.state); for (const o of others) o.update?.(0.1, st.ctx.state);
    r.setViewport(x, y, w - 4, h - 4); r.setScissor(x, y, w - 4, h - 4); r.info.reset(); r.render(st.scene, c); if (n === 3) console.log(`VIEW ${name}: calls ${r.info.render.calls}, triangles ${r.info.render.triangles}`); }); n++; if (n === 4) console.log(`SHEET built ${ms.toFixed(0)} ms`); });
}
