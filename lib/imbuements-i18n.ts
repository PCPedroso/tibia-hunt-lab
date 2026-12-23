import type { LocaleId } from '@/lib/i18n/types';

export interface ImbuementsCopy {
  goldTokenPriceLabel: string;
  goldTokenHint: string;
  tierLabel: string;
  tierNames: { 1: string; 2: string; 3: string };
  advancedToggle: string;
  resetDefaults: string;
  includeMarketFee: string;
  includeMarketFeeHint: string;
  showOwnedStock: string;
  showOwnedStockHint: string;
  compareScrolls: string;
  compareScrollsHint: string;
  shrineFeesLabel: string;
  kpiOptimalTotal: string;
  kpiPerHour: string;
  kpiCashOut: string;
  kpiSavingsVsMarket: string;
  kpiExtraVsAllToken: string;
  kpiAllTokenEqual: string;
  kpiShoppingSummary: string;
  kpiMarketItemsCount: (n: number) => string;
  kpiOnlyTokens: string;
  kpiOnlyMarket: string;
  kpiShrineTotal: (fee: string) => string;
  kitQtyLabel: string;
  includeInKit: string;
  excludedShort: string;
  decreaseQtyAria: (name: string) => string;
  increaseQtyAria: (name: string) => string;
  bestRouteLabel: string;
  routeAllMarket: string;
  routeAllToken: (tokens: number) => string;
  routeHybrid: (tokens: number, tierName: string) => string;
  routeTagOptimal: string;
  routeTagHybrid: string;
  tightMarginNote: (pct: string) => string;
  routesTableTitle: string;
  colRoute: string;
  colCost: string;
  colDelta: string;
  itemsTableTitle: string;
  colItem: string;
  colQty: string;
  colUnitPrice: string;
  colOwned: string;
  colSubtotal: string;
  scrollInputLabel: string;
  scrollBeatsCraft: (diff: string) => string;
  scrollMoreExpensive: (diff: string) => string;
  breakEvenLabel: string;
  shrineLabel: string;
  perHourLabel: string;
  shoppingTitle: string;
  shoppingSubtitle: string;
  copyList: string;
  copiedList: string;
  copyItemNameAria: (name: string) => string;
  copiedItemTitle: string;
  yanaSectionTitle: string;
  yanaEmpty: string;
  marketSectionTitle: string;
  marketEmpty: string;
  marketFeeIncluded: (fee: string) => string;
  ownedUsedHint: (used: number) => string;
  allZeroKit: string;
  referenceNote: string;
  stepBasicSuffix: string;
  stepIntricateSuffix: string;
  stepPowerfulSuffix: string;
  guideBtn: string;
  guideBtnAria: string;
  tourControlsTitle: string;
  tourControlsBody: string;
  tourAdvancedTitle: string;
  tourAdvancedBody: string;
  tourAdvancedOpenAction: string;
  tourAdvancedCloseAction: string;
  tourKpisTitle: string;
  tourKpisBody: string;
  tourSelectorTitle: string;
  tourSelectorBody: string;
  tourRoutesTitle: string;
  tourRoutesBody: string;
  tourPricesTitle: string;
  tourPricesBody: string;
  tourFooterTitle: string;
  tourFooterBody: string;
  tourShoppingTitle: string;
  tourShoppingBody: string;
}

const PT_BR: ImbuementsCopy = {
  goldTokenPriceLabel: 'Preço do Gold Token (gp)',
  goldTokenHint: '2 GT Basic · 4 GT Intricate · 6 GT Powerful (Yana)',
  tierLabel: 'Tier avaliado',
  tierNames: { 1: 'Basic', 2: 'Intricate', 3: 'Powerful' },
  advancedToggle: 'Opções avançadas',
  resetDefaults: 'Restaurar referência',
  includeMarketFee: 'Incluir taxa do Market (2,5%)',
  includeMarketFeeHint: 'Para Buy Offers (mín. 20 gp, máx. 2,5kk por oferta).',
  showOwnedStock: 'Já tenho itens no depot',
  showOwnedStockHint: 'Separa custo econômico real do desembolso imediato.',
  compareScrolls: 'Comparar Imbuement Scroll pronto',
  compareScrollsHint: 'Blank Scroll custa 25.000 gp no Albinius.',
  shrineFeesLabel: 'Taxas fixas da Shrine (gp)',
  kpiOptimalTotal: 'Melhor rota total (c/ Shrine)',
  kpiPerHour: '/ hora (20h)',
  kpiCashOut: 'Desembolso imediato:',
  kpiSavingsVsMarket: 'Economia vs. tudo no Market',
  kpiExtraVsAllToken: '+{amount} além de usar só Gold Token',
  kpiAllTokenEqual: 'Mesmo custo de usar só Gold Token',
  kpiShoppingSummary: 'Lista de compra do kit',
  kpiMarketItemsCount: (n) => (n === 1 ? '1 item no Market' : `${n} itens no Market`),
  kpiOnlyTokens: 'Apenas Gold Tokens',
  kpiOnlyMarket: 'Apenas Market (gp)',
  kpiShrineTotal: (fee) => `Shrine: ${fee}`,
  kitQtyLabel: 'No kit',
  includeInKit: 'Incluir no kit',
  excludedShort: 'Fora',
  decreaseQtyAria: (name) => `Diminuir quantidade de ${name}`,
  increaseQtyAria: (name) => `Aumentar quantidade de ${name}`,
  bestRouteLabel: 'Melhor rota',
  routeAllMarket: 'Tudo no Market (0 GT)',
  routeAllToken: (tokens) => `Pacote cheio (${tokens} GT)`,
  routeHybrid: (tokens, tierName) => `${tokens} GT (${tierName}) + restante no Market`,
  routeTagOptimal: 'Ótima',
  routeTagHybrid: 'Híbrida',
  tightMarginNote: (pct) => `Margem apertada (${pct}%) — diferença pequena.`,
  routesTableTitle: 'Comparativo por degrau (Yana vs. Market)',
  colRoute: 'Rota',
  colCost: 'Custo',
  colDelta: 'Dif.',
  itemsTableTitle: 'Preços unitários no Market',
  colItem: 'Item',
  colQty: 'Qtd',
  colUnitPrice: 'Unitário (gp)',
  colOwned: 'Tenho',
  colSubtotal: 'Subtotal',
  scrollInputLabel: 'Scroll pronto no Market (gp)',
  scrollBeatsCraft: (diff) => `Scroll economiza ${diff} vs. craftar`,
  scrollMoreExpensive: (diff) => `Craftar economiza ${diff} vs. scroll`,
  breakEvenLabel: 'Break-even GT',
  shrineLabel: 'Shrine',
  perHourLabel: 'Custo/h',
  shoppingTitle: 'Lista de Compras Ótima',
  shoppingSubtitle: 'Combinação exata de menor custo para o kit selecionado.',
  copyList: 'Copiar lista',
  copiedList: 'Lista copiada',
  copyItemNameAria: (name) => `Copiar nome de ${name}`,
  copiedItemTitle: 'Copiado',
  yanaSectionTitle: 'Trocar na NPC Yana (Adventurers’ Guild)',
  yanaEmpty: 'Nenhum pacote de Gold Token recomendado para este kit.',
  marketSectionTitle: 'Comprar no Market (gp)',
  marketEmpty: 'Nenhum creature product avulso necessário no Market.',
  marketFeeIncluded: (fee) => `Inclui taxa de Market: ${fee}`,
  ownedUsedHint: (used) => `${used} do depot`,
  allZeroKit: 'Defina pelo menos 1 imbuement no kit acima para montar a lista de compras.',
  referenceNote:
    'Os valores iniciais são referências editáveis e ficam salvos apenas no seu navegador. Confirme taxas da Shrine e do Market no seu servidor.',
  stepBasicSuffix: 'Basic',
  stepIntricateSuffix: 'Intricate',
  stepPowerfulSuffix: 'Powerful',
  guideBtn: 'Guia',
  guideBtnAria: 'Abrir guia interativo desta tela',
  tourControlsTitle: 'Preço do Gold Token e Tier',
  tourControlsBody:
    'Informe o preço atual do Gold Token no seu servidor e escolha o tier que deseja calcular (Basic 2 GT, Intricate 4 GT ou Powerful 6 GT). Toda a análise e a lista de compras atualizam na hora.',
  tourAdvancedTitle: 'Opções avançadas',
  tourAdvancedBody:
    'Ative a taxa do Market (2,5%), informe itens que já possui no depot para separar custo real do desembolso imediato, compare com Imbuement Scroll pronto e ajuste as taxas da Shrine.',
  tourAdvancedOpenAction: 'Abrir opções avançadas',
  tourAdvancedCloseAction: 'Fechar opções avançadas',
  tourKpisTitle: 'Resumo do seu kit',
  tourKpisBody:
    'Veja o menor custo total já com Shrine (e o custo por hora para 20h), quanto você economiza em relação a comprar tudo no Market ou só em GT, e um resumo rápido do que precisará adquirir.',
  tourSelectorTitle: 'Escolha um imbuement por vez',
  tourSelectorBody:
    'Clique em Void, Vampirism ou Strike para focar apenas nos preços e na melhor rota daquele imbuement. Cada aba já antecipa a rota ótima e avisa quando o item está fora do kit.',
  tourRoutesTitle: 'Otimizador híbrido por degrau',
  tourRoutesBody:
    'Aqui está o diferencial da calculadora: além de comparar tudo no Market (0 GT) vs. pacote cheio (6 GT), ela testa trocas parciais na NPC Yana (2 GT ou 4 GT) + restante no Market — muitas vezes a opção mais barata.',
  tourPricesTitle: 'Preços editáveis e cópia rápida',
  tourPricesBody:
    'Edite o valor unitário de cada creature product direto na tabela (fica salvo no seu navegador). Use o ícone discreto ao lado do nome para copiar e colar direto na busca do Market.',
  tourFooterTitle: 'Métricas rápidas e controle do kit',
  tourFooterBody:
    'Confira o break-even do Gold Token (até que preço ainda compensa pagar em GT), a taxa da Shrine e o custo por hora. Desmarque “Incluir no kit” caso não vá fazer este imbuement agora.',
  tourShoppingTitle: 'Lista de Compras Ótima',
  tourShoppingBody:
    'O plano exato de compras para o seu kit: o que trocar em GT na Yana e quais produtos avulsos comprar no Market (com cópia rápida por item). Clique em “Copiar lista” para levar tudo para o chat ou bloco de notas.',
};

const EN: ImbuementsCopy = {
  goldTokenPriceLabel: 'Gold Token price (gp)',
  goldTokenHint: '2 GT Basic · 4 GT Intricate · 6 GT Powerful (Yana)',
  tierLabel: 'Evaluated tier',
  tierNames: { 1: 'Basic', 2: 'Intricate', 3: 'Powerful' },
  advancedToggle: 'Advanced options',
  resetDefaults: 'Reset reference',
  includeMarketFee: 'Include Market fee (2.5%)',
  includeMarketFeeHint: 'For Buy Offers (min 20 gp, max 2.5kk per offer).',
  showOwnedStock: 'I own items in depot',
  showOwnedStockHint: 'Separates economic value from immediate cash-out.',
  compareScrolls: 'Compare ready Imbuement Scroll',
  compareScrollsHint: 'Blank Scroll costs 25,000 gp at Albinius.',
  shrineFeesLabel: 'Fixed Shrine fees (gp)',
  kpiOptimalTotal: 'Optimal total (incl. Shrine)',
  kpiPerHour: '/ hour (20h)',
  kpiCashOut: 'Immediate cash-out:',
  kpiSavingsVsMarket: 'Savings vs. all Market',
  kpiExtraVsAllToken: '+{amount} cheaper than all Gold Tokens',
  kpiAllTokenEqual: 'Same cost as all Gold Tokens',
  kpiShoppingSummary: 'Kit shopping summary',
  kpiMarketItemsCount: (n) => (n === 1 ? '1 Market item' : `${n} Market items`),
  kpiOnlyTokens: 'Gold Tokens only',
  kpiOnlyMarket: 'Market only (gp)',
  kpiShrineTotal: (fee) => `Shrine: ${fee}`,
  kitQtyLabel: 'In kit',
  includeInKit: 'Include in kit',
  excludedShort: 'Off',
  decreaseQtyAria: (name) => `Decrease ${name} quantity`,
  increaseQtyAria: (name) => `Increase ${name} quantity`,
  bestRouteLabel: 'Best route',
  routeAllMarket: 'All Market (0 GT)',
  routeAllToken: (tokens) => `Full bundle (${tokens} GT)`,
  routeHybrid: (tokens, tierName) => `${tokens} GT (${tierName}) + rest on Market`,
  routeTagOptimal: 'Best',
  routeTagHybrid: 'Hybrid',
  tightMarginNote: (pct) => `Tight margin (${pct}%) — small gap.`,
  routesTableTitle: 'Step-wise route comparison (Yana vs. Market)',
  colRoute: 'Route',
  colCost: 'Cost',
  colDelta: 'Diff.',
  itemsTableTitle: 'Market unit prices',
  colItem: 'Item',
  colQty: 'Qty',
  colUnitPrice: 'Unit (gp)',
  colOwned: 'Owned',
  colSubtotal: 'Subtotal',
  scrollInputLabel: 'Ready scroll on Market (gp)',
  scrollBeatsCraft: (diff) => `Scroll saves ${diff} vs. crafting`,
  scrollMoreExpensive: (diff) => `Crafting saves ${diff} vs. scroll`,
  breakEvenLabel: 'GT break-even',
  shrineLabel: 'Shrine',
  perHourLabel: 'Cost/h',
  shoppingTitle: 'Optimal Shopping List',
  shoppingSubtitle: 'Exact lowest-cost combination for your selected kit.',
  copyList: 'Copy list',
  copiedList: 'Copied',
  copyItemNameAria: (name) => `Copy ${name} name`,
  copiedItemTitle: 'Copied',
  yanaSectionTitle: 'Trade at NPC Yana (Adventurers’ Guild)',
  yanaEmpty: 'No Gold Token bundles recommended for this kit.',
  marketSectionTitle: 'Buy on Market (gp)',
  marketEmpty: 'No individual creature products needed on Market.',
  marketFeeIncluded: (fee) => `Includes Market fee: ${fee}`,
  ownedUsedHint: (used) => `${used} in depot`,
  allZeroKit: 'Add at least 1 imbuement to your kit above to build the shopping list.',
  referenceNote:
    'Initial prices are editable references saved locally in your browser. Verify Shrine and Market fees for your server.',
  stepBasicSuffix: 'Basic',
  stepIntricateSuffix: 'Intricate',
  stepPowerfulSuffix: 'Powerful',
  guideBtn: 'Guide',
  guideBtnAria: 'Open interactive guide for this screen',
  tourControlsTitle: 'Gold Token price & tier',
  tourControlsBody:
    'Enter the current Gold Token price on your server and select the tier to evaluate (Basic 2 GT, Intricate 4 GT, or Powerful 6 GT). Every calculation and shopping list updates instantly.',
  tourAdvancedTitle: 'Advanced options',
  tourAdvancedBody:
    'Toggle the Market fee (2.5%), track items you already own in depot to split real value from cash-out, compare against ready Imbuement Scrolls, and customize Shrine fees.',
  tourAdvancedOpenAction: 'Open advanced options',
  tourAdvancedCloseAction: 'Close advanced options',
  tourKpisTitle: 'Kit summary KPIs',
  tourKpisBody:
    'Review the lowest total cost including Shrine fees (plus cost per hour for 20h), how much you save vs. all-Market or all-GT, and a quick overview of what to buy.',
  tourSelectorTitle: 'Focus on one imbuement at a time',
  tourSelectorBody:
    'Switch between Void, Vampirism, and Strike to inspect only its prices and best route. Each tab previews the winning route and marks items that are excluded from your kit.',
  tourRoutesTitle: 'Step-wise hybrid optimizer',
  tourRoutesBody:
    'Beyond comparing all-Market (0 GT) vs. full bundle (6 GT), the calculator tests partial Yana bundles (2 GT or 4 GT) + remaining items on Market — frequently the cheapest route.',
  tourPricesTitle: 'Editable prices & quick copy',
  tourPricesBody:
    'Edit each creature product unit price inline (saved locally in your browser). Click the copy icon beside any item name to paste it straight into the Market search.',
  tourFooterTitle: 'Break-even metrics & kit toggle',
  tourFooterBody:
    'Check the Gold Token break-even price, Shrine fee, and cost per hour. Uncheck “Include in kit” if you are skipping this imbuement for your hunt.',
  tourShoppingTitle: 'Optimal shopping list',
  tourShoppingBody:
    'Your exact lowest-cost plan: bundles to trade at Yana and loose products to buy on Market (with per-item name copy). Use “Copy list” to save or share the full plan.',
};

const ES: ImbuementsCopy = {
  goldTokenPriceLabel: 'Precio del Gold Token (gp)',
  goldTokenHint: '2 GT Basic · 4 GT Intricate · 6 GT Powerful (Yana)',
  tierLabel: 'Tier evaluado',
  tierNames: { 1: 'Basic', 2: 'Intricate', 3: 'Powerful' },
  advancedToggle: 'Opciones avanzadas',
  resetDefaults: 'Restaurar referencia',
  includeMarketFee: 'Incluir tasa del Market (2,5%)',
  includeMarketFeeHint: 'Para Buy Offers (mín. 20 gp, máx. 2,5kk por oferta).',
  showOwnedStock: 'Ya tengo ítems en depot',
  showOwnedStockHint: 'Separa el valor económico real del gasto inmediato.',
  compareScrolls: 'Comparar Imbuement Scroll listo',
  compareScrollsHint: 'Blank Scroll cuesta 25.000 gp en Albinius.',
  shrineFeesLabel: 'Tasas fijas de Shrine (gp)',
  kpiOptimalTotal: 'Mejor ruta total (c/ Shrine)',
  kpiPerHour: '/ hora (20h)',
  kpiCashOut: 'Desembolso inmediato:',
  kpiSavingsVsMarket: 'Ahorro vs. todo en Market',
  kpiExtraVsAllToken: '+{amount} menos que usar solo Gold Token',
  kpiAllTokenEqual: 'Mismo costo que usar solo Gold Token',
  kpiShoppingSummary: 'Resumen de compra del kit',
  kpiMarketItemsCount: (n) => (n === 1 ? '1 ítem en Market' : `${n} ítems en Market`),
  kpiOnlyTokens: 'Solo Gold Tokens',
  kpiOnlyMarket: 'Solo Market (gp)',
  kpiShrineTotal: (fee) => `Shrine: ${fee}`,
  kitQtyLabel: 'En el kit',
  includeInKit: 'Incluir en el kit',
  excludedShort: 'Fuera',
  decreaseQtyAria: (name) => `Reducir cantidad de ${name}`,
  increaseQtyAria: (name) => `Aumentar cantidad de ${name}`,
  bestRouteLabel: 'Mejor ruta',
  routeAllMarket: 'Todo en Market (0 GT)',
  routeAllToken: (tokens) => `Paquete completo (${tokens} GT)`,
  routeHybrid: (tokens, tierName) => `${tokens} GT (${tierName}) + resto en Market`,
  routeTagOptimal: 'Óptima',
  routeTagHybrid: 'Híbrida',
  tightMarginNote: (pct) => `Margen ajustado (${pct}%) — diferencia pequeña.`,
  routesTableTitle: 'Comparativa por escalón (Yana vs. Market)',
  colRoute: 'Ruta',
  colCost: 'Costo',
  colDelta: 'Dif.',
  itemsTableTitle: 'Precios unitarios en Market',
  colItem: 'Ítem',
  colQty: 'Cant.',
  colUnitPrice: 'Unitario (gp)',
  colOwned: 'Tengo',
  colSubtotal: 'Subtotal',
  scrollInputLabel: 'Scroll listo en Market (gp)',
  scrollBeatsCraft: (diff) => `Scroll ahorra ${diff} vs. craftear`,
  scrollMoreExpensive: (diff) => `Craftear ahorra ${diff} vs. scroll`,
  breakEvenLabel: 'Equilibrio GT',
  shrineLabel: 'Shrine',
  perHourLabel: 'Costo/h',
  shoppingTitle: 'Lista de Compras Óptima',
  shoppingSubtitle: 'Combinación exacta de menor costo para el kit seleccionado.',
  copyList: 'Copiar lista',
  copiedList: 'Lista copiada',
  copyItemNameAria: (name) => `Copiar nombre de ${name}`,
  copiedItemTitle: 'Copiado',
  yanaSectionTitle: 'Canjear con NPC Yana (Adventurers’ Guild)',
  yanaEmpty: 'No se recomiendan paquetes de Gold Token para este kit.',
  marketSectionTitle: 'Comprar en Market (gp)',
  marketEmpty: 'No hacen falta creature products sueltos en el Market.',
  marketFeeIncluded: (fee) => `Incluye tasa de Market: ${fee}`,
  ownedUsedHint: (used) => `${used} en depot`,
  allZeroKit: 'Define al menos 1 imbuement en el kit de arriba para generar la lista.',
  referenceNote:
    'Los precios iniciales son referencias editables guardadas en tu navegador. Verifica tasas de Shrine y Market en tu servidor.',
  stepBasicSuffix: 'Basic',
  stepIntricateSuffix: 'Intricate',
  stepPowerfulSuffix: 'Powerful',
  guideBtn: 'Guía',
  guideBtnAria: 'Abrir guía interactiva de esta pantalla',
  tourControlsTitle: 'Precio del Gold Token y tier',
  tourControlsBody:
    'Ingresa el precio actual del Gold Token en tu servidor y elige el tier a evaluar (Basic 2 GT, Intricate 4 GT o Powerful 6 GT). Todo el cálculo y la lista se actualizan al instante.',
  tourAdvancedTitle: 'Opciones avanzadas',
  tourAdvancedBody:
    'Activa la tasa del Market (2,5%), indica ítems que ya tienes en el depot para separar costo real del gasto inmediato, compara con Imbuement Scroll listo y ajusta tasas de Shrine.',
  tourAdvancedOpenAction: 'Abrir opciones avanzadas',
  tourAdvancedCloseAction: 'Cerrar opciones avanzadas',
  tourKpisTitle: 'Resumen de tu kit',
  tourKpisBody:
    'Revisa el menor costo total con Shrine (y costo por hora en 20h), el ahorro frente a todo en Market o solo GT, y un resumen rápido de lo que debes comprar.',
  tourSelectorTitle: 'Elige un imbuement a la vez',
  tourSelectorBody:
    'Cambia entre Void, Vampirism y Strike para enfocarte solo en sus precios y mejor ruta. Cada pestaña muestra un adelanto de la ruta óptima e indica si está fuera del kit.',
  tourRoutesTitle: 'Optimizador híbrido por escalón',
  tourRoutesBody:
    'Además de comparar todo en Market (0 GT) vs. paquete completo (6 GT), evalúa canjes parciales con NPC Yana (2 GT o 4 GT) + resto en Market — muchas veces la opción más económica.',
  tourPricesTitle: 'Precios editables y copia rápida',
  tourPricesBody:
    'Edita el precio unitario de cada creature product en la tabla (se guarda en tu navegador). Usa el ícono junto al nombre para copiar y pegar directo en el Market.',
  tourFooterTitle: 'Métricas clave y control del kit',
  tourFooterBody:
    'Consulta el punto de equilibrio del Gold Token, la tasa de Shrine y el costo por hora. Desmarca “Incluir en el kit” si no harás este imbuement ahora.',
  tourShoppingTitle: 'Lista de Compras Óptima',
  tourShoppingBody:
    'El plan exacto de menor costo: qué canjear en GT con Yana y qué ítems comprar sueltos en el Market (con copia rápida por ítem). Usa “Copiar lista” para llevar el resumen completo.',
};

export function getImbuementsCopy(locale: LocaleId): ImbuementsCopy {
  if (locale === 'en-US') return EN;
  if (locale === 'es-ES') return ES;
  return PT_BR;
}
