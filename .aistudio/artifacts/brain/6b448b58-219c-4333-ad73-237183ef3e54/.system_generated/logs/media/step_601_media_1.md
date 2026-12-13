CONTEXTO IMPORTANTE SOBRE O firestore.rules

A versão atual do /firestore.rules FUNCIONA (o usuário confirmou). Ela é a baseline. Não reverta, não "reative validações completas" e não reescreva o arquivo sem pedido explícito do usuário.

CAUSA DO ERRO ANTERIOR
O erro "Missing or insufficient permissions" em users/{uid}/workspace/state vinha do limite de expressões avaliadas por requisição do Firestore Rules (cerca de 1000 para operações em um único documento; também há limite de 10 chamadas get/exists e de profundidade de funções). Estourar o limite faz a regra falhar e o cliente recebe o mesmo erro genérico de permissão negada. Por isso "cada função passa sozinha" não prova que o conjunto passa.

O que consome expressões: cada operador, acesso a campo, chamada de função, elemento de lista literal (hasOnly/hasAll/in) e cada reavaliação de um mapa aninhado. Uma lista literal grande em hasOnly custa uma expressão por elemento.

REGRAS DE TRABALHO
1. Mudou uma regra? Altere UMA coisa por vez e teste antes da próxima.
2. Teste de verdade: use o Rules Playground do Firebase Console ou o Emulator com @firebase/rules-unit-testing, usando o payload REAL que saveWorkspaceToCloud envia (faça console.log do JSON enviado). Lint NÃO valida limite de expressões nem comportamento; nunca diga "validado" com base só no lint.
3. Mantenha o workspace barato: nas regras valide apenas dono (ownerId), tipos básicos, tamanho de listas/mapas e chaves permitidas. Validação detalhada de poções, combatStats e uiPrefs fica no cliente (ex.: zod). Não valide mapas aninhados fundo nas regras.
4. Dentro de funções, guarde subobjetos com `let` e leia cada objeto aninhado uma vez. Chame get()/exists() uma vez por documento (guarde em let), nunca repetidamente.
5. Se criar ou renomear campos no objeto salvo no workspace, atualize o firestore.rules (lista de chaves permitidas, se existir) e o cliente juntos.
6. No cliente: use serverTimestamp() para createdAt/updatedAt, nunca envie undefined (use null ou omita o campo), mantenha ownerId == auth.uid, e não reenvie createdAt em updates.
7. Quando o usuário disser que algo "passou", trate aquele arquivo como a versão boa: salve uma cópia (ex.: firestore.rules.working) ou faça commit antes de qualquer nova mudança.
8. Se o erro voltar, NÃO tente adivinhar. Capture o payload, rode no Playground/Emulator, leia o motivo da negação (campo ausente, tipo errado ou limite excedido) e corrija só isso.
9. Ao terminar qualquer mudança, informe ao usuário exatamente o que mudou, o que foi testado e como (Playground/Emulator ou apenas lint).