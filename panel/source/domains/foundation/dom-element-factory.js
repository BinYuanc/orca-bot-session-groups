const tag = (type, cl = '', txt = '') => {
  let e = document.createElement(type);
  e.className = cl;
  e.textContent = txt;
  return e;
};
