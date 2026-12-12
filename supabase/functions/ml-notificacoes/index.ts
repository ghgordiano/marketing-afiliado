// Endereço de notificações exigido pelo cadastro da aplicação do Mercado Livre.
// Não assinamos nenhum tópico: só respondemos 200 para o ML não marcar falha.
Deno.serve(() => new Response("ok", { status: 200 }));
