function stopMeteor() {
  const el = $('pixel-meteor');
  if (el) el.removeAttribute('data-active');
  clearTimeout(meteorTimeout);
  meteorTimeout = null;
}
