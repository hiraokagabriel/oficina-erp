/* Tema salvo (chave "oficina.theme" no localStorage): aplica antes do primeiro desenho, sem flash.
   Sem valor salvo, segue o tema escuro padrão. Arquivo externo porque a CSP proíbe script inline. */
try {
  var saved = localStorage.getItem('oficina.theme');
  if (saved === 'pastel' || saved === 'neobrutal') {
    document.documentElement.setAttribute('data-theme', 'pastel');
    if (saved === 'neobrutal') document.documentElement.setAttribute('data-skin', 'neobrutal');
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#F2F3F4');
  }
} catch (e) { /* localStorage indisponível: segue o escuro */ }
