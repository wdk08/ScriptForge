// Reused from PlotForge js/forge/merge.js; no sibling files modified.
// Provider-neutral, lossless three-way JSON merge. No network or storage dependencies.
const missing = Symbol('missing');
const object = v => v !== missing && v !== null && typeof v === 'object' && !Array.isArray(v);
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (object(a) && object(b)) { const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined); return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && same(a[k], b[k])); }
  return false;
}
export function mergeDocuments(base, local, cloud, { choices = {}, localPaths = [['view']], mergeString=()=>undefined } = {}) {
  const conflicts = [];
  const conflict = (path, a, b, c, reason = 'Both versions changed this value') => {
    const key = JSON.stringify(path), entry = { key, path, reason, local: b === missing ? null : b, cloud: c === missing ? null : c, localExists: b !== missing, cloudExists: c !== missing };
    if (!['local', 'cloud'].includes(choices[key])) conflicts.push(entry);
    return choices[key] === 'cloud' ? c : b;
  };
  function visit(a, b, c, path) {
    if (localPaths.some(p => same(p, path))) return b;
    if (same(b, c)) return b;
    if (same(a, b)) return c;
    if (same(a, c)) return b;
    if (object(b) && object(c) && (object(a) || a === missing)) {
      const keys = new Set([...Object.keys(a === missing ? {} : a), ...Object.keys(b), ...Object.keys(c)]);
      return Object.fromEntries([...keys].flatMap(key => { const get = value => value !== missing && Object.hasOwn(value, key) && value[key] !== undefined ? value[key] : missing; const result = visit(get(a), get(b), get(c), [...path, key]); return result === missing ? [] : [[key, result]]; }));
    }
    const entities = v => Array.isArray(v) && v.every(item => object(item) && typeof item.id === 'string') && new Set(v.map(item => item.id)).size === v.length;
    if (entities(b) && entities(c) && (entities(a) || a === missing)) {
      const arrays = [a === missing ? [] : a, b, c], maps = arrays.map(items => new Map(items.map(item => [item.id, item]))), ids = [...new Set(arrays.flatMap(items => items.map(item => item.id)))], merged = new Map();
      for (const id of ids) { const item = visit(...maps.map(map => map.get(id) ?? missing), [...path, id]); if (item !== missing) merged.set(id, item); }
      const sequences = arrays.map(items => items.map(item => item.id).filter(id => merged.has(id)));
      const [original, left, right] = sequences, baseSet = new Set(original);
      const orderChanged = seq => !same(seq.filter(id => baseSet.has(id)), original.filter(id => seq.includes(id)));
      const edges = new Map([...merged.keys()].map(id => [id, new Set()])), degree = new Map([...merged.keys()].map(id => [id, 0]));
      const constraints = (seq, onlyNew = false) => { for (let i = 1; i < seq.length; i++) { const x = seq[i - 1], y = seq[i]; if (onlyNew && baseSet.has(x) && baseSet.has(y)) continue; if (!edges.get(x).has(y)) { edges.get(x).add(y); degree.set(y, degree.get(y) + 1); } } };
      if (!orderChanged(left) && !orderChanged(right)) { constraints(left); constraints(right); }
      else { if (orderChanged(left)) constraints(left); else constraints(left, true); if (orderChanged(right)) constraints(right); else constraints(right, true); }
      // Prefer each branch's consecutive items when both insert at one gap.
      // FIFO interleaves new cue/dialogue or scene/body pairs, changing meaning.
      const rank=new Map([...new Set([...left,...right,...ids])].map((id,i)=>[id,i])),ready=ids.filter(id=>merged.has(id)&&!degree.get(id)),queue=[];
      while(ready.length){ready.sort((a,b)=>rank.get(a)-rank.get(b));const current=ready.shift();queue.push(current);for(const id of edges.get(current)){degree.set(id,degree.get(id)-1);if(!degree.get(id))ready.push(id);}}
      if (queue.length === merged.size) return queue.map(id => merged.get(id));
      const chosen = conflict([...path, '$order'], original, left, right, 'The two versions reordered these items differently');
      return [...new Set([...chosen, ...ids])].filter(id => merged.has(id)).map(id => merged.get(id));
    }
    if(typeof a==='string'&&typeof b==='string'&&typeof c==='string'){const merged=mergeString(a,b,c,path);if(merged!==undefined)return merged;}
    return conflict(path, a, b, c, b === missing || c === missing ? 'One version deleted an item edited in the other' : undefined);
  }
  return { document: visit(base ?? missing, local, cloud, []), conflicts };
}
