/* Tema salvo (chave "oficina.theme" no localStorage): aplica antes do primeiro desenho, sem flash.
   Sem valor salvo, segue o tema escuro padrão. Arquivo externo porque a CSP proíbe script inline.
   Espelha THEME_ATTRS de src/utils/theme.ts: neobrutal = pele (data-skin) sobre o claro ou o escuro. */
try {
  var saved = localStorage.getItem('oficina.theme');
  var root = document.documentElement;
  if (saved === 'pastel' || saved === 'neobrutal') {
    root.setAttribute('data-theme', 'pastel');
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#F2F3F4');
  } else if (saved === 'neobrutal-dark') {
    root.setAttribute('data-theme', 'dark');
  }
  if (saved === 'neobrutal' || saved === 'neobrutal-dark') root.setAttribute('data-skin', 'neobrutal');
} catch (e) { /* localStorage indisponível: segue o escuro */ }
