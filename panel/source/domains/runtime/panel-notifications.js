function say(t, err = false, ok = false) {
  status.textContent = t;
  status.className = 'status' + (err ? ' err' : ok ? ' ok' : '');
}
