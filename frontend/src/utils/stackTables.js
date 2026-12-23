/**
 * On phones a wide table becomes a list of cards (see "Tables on phones" in
 * globals.css). Each cell needs its column name for that, so this copies the
 * header text onto the cells of every table in the page, as they appear.
 * Tables with more than 9 columns (registers) keep scrolling sideways.
 */
const label = (root) => root.querySelectorAll('.table-wrapper > table').forEach(table => {
  const heads = [...table.querySelectorAll('thead tr:last-child th')];
  if (heads.length < 3 || heads.length > 9) { delete table.dataset.stack; return; }
  table.dataset.stack = '';
  table.querySelectorAll('tbody tr').forEach(tr => {
    [...tr.children].forEach((td, i) => {
      const text = tr.children.length === heads.length ? heads[i].textContent.trim() : '';
      if ((td.dataset.label || '') !== text) td.dataset.label = text;
    });
  });
});

export const watchTables = (root) => {
  let frame;
  const run = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => label(root)); };
  const observer = new MutationObserver(run);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  run();
  return () => { cancelAnimationFrame(frame); observer.disconnect(); };
};
