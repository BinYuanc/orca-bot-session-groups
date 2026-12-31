function drawTop() {
  $('top-menu').replaceChildren();
  $('options').setAttribute('aria-expanded', String(groupMenu?.kind === 'header'));
}
