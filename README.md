# Abeja en apuros 🐝

Juego VR para Meta Quest 3: vuelo sobre raíles montado en una abeja, a escala
de insecto. Tres mundos de ~3 minutos con globos de pintura rosa/cian,
puntuación independiente por mundo y total acumulado al final:
**1) el prado al atardecer, 2) el castillo al anochecer, 3) la nieve
al amanecer**. En la portada se puede elegir mundo para probarlo
directamente; al terminar cada uno, Repetir, Continuar al siguiente o Inicio
para elegir otro escenario desde la propia pantalla final.

## Mundo 2: el castillo al anochecer (`js/mundo-castillo.js`)

Salida al sur con looping sobre el camino, picado al foso, rodeo amplio
de las murallas, **entrada por la ventana oeste** (ralentiza, marco
luminoso), **sala de armaduras** con estandartes, chimenea, antorchas
y gato, **espiral interior de la torre** (1,5 vueltas, r=17, lenta),
salida entre **gárgolas** que te miran, tonel bajando por el este y
regreso. Cuervos en las almenas, búho en la torre, murciélagos en la
sala, luna y estrellas, música nocturna grave con campana lejana al
pasar hitos. Globos junto a escudos, estandartes y gárgolas; móviles: el
estandarte oeste, el de la sala y la del cuervo mensajero.
Auditoría: 2.059 m, 200 s con turbo, sin saltos. La ruta se auditó
con raycast contra las 558 mallas visuales sólidas y contra los
colisionables: **0 intersecciones** (antes la salida de la sala iba
pegada al borde del hueco, la entrada a la torre cortaba el muro en
diagonal fuera del hueco y un árbol caía sobre el tramo este; ahora
la salida va por el centro del hueco, la entrada a la torre alineada
con su hueco oeste y hay pasillo libre de árboles junto a la ruta).

## Mundo 3: la nieve al amanecer (`js/mundo-nieve.js`)

Descenso en eslalon suave por la **pista** entre pinos nevados y
**telesilla** en movimiento, tonel sobre la pista, **gruta de hielo**
con cristales emisivos y estalactitas, **valle** con looping, regreso
subiendo por la **montaña** entre pinos junto a la **cabaña** con humo.
Zorro blanco que cruza la pista, búho nival, ciervos pastando,
ardillas, copos cayendo, nieve azul/rosa con destellos y música
luminosa de mañana. Globos en señales, cristales y muñecos; móviles:
las dos del telesilla, la estalactita y la del muñeco del regreso.
Auditoría: 2.272 m, 198 s con turbo, yaw máx. 24,8 °/s (giro del valle a baja
velocidad), pitch 39,7 °/s (looping), roll 29,7°, sin saltos.

## Mundo 1: zona base con globos de pintura y puntuación

La zona del prado es la base de todos los biomas siguientes, así que esta
versión la deja completa y viva:

- **Viaje de ~3 minutos** (2.326 m, vuelta auditada de 182 s, el triple
  que el óvalo anterior): sales junto a la casa del prado, haces el
  looping, rodeas la **casa de piedra**, pasas sobre el **molino** de
  aspas girando, de perfil junto al **tractor** rojo con remolque de
  heno, junto al **cobertizo** y sobre el **estanque con puente**, y
  vuelves a casa. Cada hito es un checkpoint: zumbido, campanita y
  cartel con su nombre al pasar.
- **Viento visible en toda la zona**, con dirección dominante al
  noreste: oleadas con franjas claras/oscuras recorren hierba, campos
  y suelo como un trigal, con ráfagas periódicas. Balanceo amplio en
  puntas de hierba (9.800 briznas), flores con cabeceo de cabeza sin
  despegarse del tallo (230), copas de hojas de los 35 árboles, juncos,
  campos de trigo/lavanda/girasoles, ropa tendida, humo inclinado,
  polen y hojas llevadas por el aire. Todo en shaders instanciados con
  uniformes compartidos y desplazamiento en unidades de mundo.
- **Insectos amigables con vida propia** (`js/insectos.js`): nada de
  escolta. 10 abejas con rutas cerradas entre territorios que se cruzan
  contigo cerca de los hitos, 12 mariposas entre sus flores, 6
  libélulas patrullando estanque y charco, 26 mariquitas paseando,
  8 saltamontes que saltan al pasar cerca y 240 luciérnagas.
- **Sonido de paseo** (`js/sonido.js`): zumbido corto al despegar
  (~1,8 s) y breve en cada checkpoint (~1,1 s), sin brisa ni grillos
  continuos. Música generativa WebAudio sin archivos —piano, cuerdas,
  bajo, arpegio y contracanto, melodía pentatónica que no se repite de
  forma obvia— con capas por hito: pleno cerca del molino, solo piano
  sobre el estanque y ducking suave en el looping.
- **Vuelta gráfica** en realismo estilizado tipo animación cuidada,
  acorde a la abeja con pelaje: árboles con raíces, ramas bifurcadas y
  copa de miles de tarjetas de hojas instanciadas (textura procedural,
  alphaTest) en vez de esferas; flores con pétalos con forma, vetas y
  centro texturizado; sombras falsas orientadas según el sol y
  oclusión de contacto en bases; texturas con desgaste en madera,
  tejas, piedra y pared, ventanas con reflejo y neumáticos con dibujo.
- Escenografía cosida con senderos y vallas: dos casas, molino con
  sacos de grano, tractor con faros encendidos, cobertizo, estanque con
  puente de madera, nenúfares, lotos y ondas, campos, colinas lejanas
  que cierran la zona y oclusión falsa sin sombras dinámicas.
- Mirada libre sentado; abeja siempre visible bajo ti como referencia.
- Anti-mareo: banking físico anticipado y viñeta suave en el looping.
- **Disparo de pintura con ambos mandos** (`js/pintura.js`): rosa con
  la mano izquierda y cian con la derecha, gatillo para disparar con
  cadencia tranquila (una bola cada 0,62 s por mano, mantener repite
  a ese ritmo, sin dobles bolas), guía fina y tenue sin punto final
  que insinúa la curva balística de la bola (inercia del vuelo y
  caída suave) y se desvanece, bolas con gravedad suave que **manchan** suelo, edificios,
  árboles e insectos amigables (sin dañarlos; la mancha se va en ~14 s
  en ellos y ~20 s en superficies), salpicadura de gotas, sonido de
  disparo/chapoteo. Sin temblor de cámara al disparar (mareaba).
  En escritorio, clic corto dispara (mitad izquierda rosa, derecha cian).
- **Globos 360° y puntuación** (`js/dianas.js`): 24 globos repartidos
  por las 6 zonas (4 por zona: 3 de un golpe, 100 pts, y 1 de varios
  golpes, 3 impactos, 50+50+150=250 pts, más grande y con corona
  dorada; 2 rosa y 2 cian por zona). Sustituyen a las dianas planas,
  que a veces quedaban mal orientadas: la esfera con franjas del color
  exigido, banda ecuatorial y nudo se lee desde cualquier ángulo,
  flota amarrada con una cuerda a su soporte, se mece y gira despacio.
  Cada globo solo cuenta con su color; el color equivocado no suma,
  resta 25 y suena distinto. Al estallar: confeti de pintura, sonido
  de globo y puntos flotantes; pips en anillo y manchas de progreso
  en los de varios golpes.
  **Fórmula final**: `total = base + round(base × 0,5 × aciertos/disparos)`,
  donde base es puntos de globos menos penalizaciones: la precisión
  aporta hasta un 50 % extra. Al completar la vuelta, pantalla final
  clara con el total en grande, globos y precisión, desglose por zona
  en dos columnas y el cálculo explicado paso a paso en lenguaje
  simple, con letra más pequeña y layout con aire para que nada se
  superponga, y botones Repetir / Inicio / Continuar seleccionables
  con el rayo del mando o clic en escritorio. Inicio abre un selector
  de escenario en VR para elegir otro mundo sin salir del visor.
- **Asiento adelantado**: el jugador va más adelante y alto sobre la
  abeja (abeja más baja y retrasada en el rig); las alas quedan abajo
  y a los lados sin tapar el centro, con cabeza y antenas visibles
  como referencia anti-mareo. El apuntado sale de los mandos igual.
- **Horizonte cerrado**: el cielo y un disco lejano siguen al jugador,
  el shader del cielo se funde al color de la niebla bajo el horizonte
  y las colinas tapan el borde: ya no se ve el círculo negro al mirar
  a lo lejos (era la esfera del cielo recortada por el far de cámara).
- **Estelas de velocidad suaves**: textura redonda con degradado,
  más finas y tenues; sensación de vuelo sin cuadrados duros.
- **Mensajes de zona** más pequeños: aparecen centrados y enseguida
  suben a la parte superior antes de desvanecerse.
- **Banking más marcado** (×2,8, máx. 32,7°) y **tonel** completo
  sobre el eje de vuelo en la recta oeste (140 m de arco, ~10 s,
  roll máx. 51,8°/s con entrada/salida suaves), además del looping.
- **Todo asentado en el suelo** (`js/terreno.js`): el suelo es un plano
  segmentado con relieve suave y explanadas aplanadas bajo edificios,
  estanque y charco; cada elemento (hierba, flores, árboles, casas,
  vallas, senderos, sombras de contacto) se coloca a la altura real
  del terreno en su punto con un pequeño enterrado. Antes el suelo
  tenía relieve pero todo se colocaba a y=0 y flotaba.
- **Insectos con más personalidad**: mariposas con dibujo de ala
  (borde, lunares y ojo) que se posan en flores a descansar, libélulas
  con cola segmentada y dos pares de alas iridiscentes que hacen
  pasadas y se quedan suspendidas, abejas con vello, mejillas y
  cestitas que frenan a inspeccionar flores, mariquitas con patitas
  que caminan sobre el suelo real y saltamontes con ojos y antenas.
- **Estabilidad visual**: las densidades de copa/hierba/campos ya no
  cambian de golpe con la calidad adaptativa; interpolan en ~4 s y
  con recortes más suaves, y la niebla oculta el límite de dibujo.
- **Motion blur**: no viable como postproceso estéreo en Quest sin
  romper el framerate; se simula la sensación con viñeta en maniobras,
  estelas de velocidad junto a la cámara y estela en las bolas.
- **Turbo en tramos rectos de espera**: lejos de cualquier globo y con
  curvatura baja, la velocidad sube hasta ×1,6 con entrada/salida
  gaussianas y la aceleración longitudinal de siempre (auditada
  ≤1,15 m/s²), frenando solo al acercarse a la siguiente zona.
  Efectos: estelas más presentes, leve viñeta dinámica, viento que
  sube de volumen y tono, y un punto de FOV en escritorio.
- **Efectos de luz sin sobrecargar**: flare suave (halo + fantasmas)
  al mirar hacia el sol o la luna, resplandores cálidos que crecen
  al acercarte a antorchas, chimenea, ventana, cristales de la gruta
  o reflejos en el agua, y destellos ambientales (rocío en el
  estanque, polvo dorado en la sala, cristales en la gruta). Todo
  sprites aditivos; la calidad adaptativa los recorta en nivel 2.
- **Bob orgánico del vuelo**: la abeja sube y baja como siguiendo una
  onda lenta (periodo 3,2 s, amplitud vertical 0,16 m, lateral
  0,05 m, cabeceo ~1,3° y balanceo ~1° acompasados); la cámara y los
  mandos siguen solo el 45 % de la traslación y sin rotar, así el
  horizonte queda estable. La envolvente (muelle amortiguado, ~2 s)
  lo reduce en maniobras fuertes, turbo, zonas lentas interiores y
  al disparar, y lo apaga en la pantalla final.
- Sin enemigos: los globos son el objetivo; la pintura también mancha el mundo.

### Vuelo del viaje y auditoría de tirones

El recorrido ya no es un óvalo: es un viaje con rectas largas y curvas
amplísimas alrededor de cada hito, una sola pirueta (el looping, con
aproximación y salida rectas) y un picado suave sobre el estanque.
Transiciones tipo clotoide (gaussiana sobre el arco), marcos por
transporte paralelo, banking físico suavizado y anticipado e
interpolación C1 entre muestras. La auditoría cazó y corrigió un pico
de rumbo en la unión de vuelta con la recta del looping (la velocidad
mínima impedía frenar lo bastante en esa curva).

Auditoría numérica fotograma a fotograma a 72 Hz integrando la velocidad
real, picos en todo el circuito incluido el cierre (antes → después):

| Magnitud | Óvalo anterior | Viaje actual | Límite |
|---|---|---|---|
| Longitud / duración | 743 m / ~65 s | **2.326 m / 182 s** | triple ✓ |
| Yaw fuera del looping | 12,0 °/s | **11,8 °/s** | ≤20 ✓ |
| Pitch fuera del looping | 5,6 °/s | **0,7 °/s** | ≤15 ✓ |
| Roll (variación) | 5,7 °/s | **11,4 °/s** suave, sin picos | gradual ✓ |
| Inclinación máxima | 11,7° | **23,4°** | banking legible ✓ |
| Aceleración longitudinal | 1,12 m/s² | **1,03 m/s²** | ≤1,2 ✓ |
| Aceleración lateral | 2,58 m/s² | **2,27 m/s²** | — |
| Aceleración angular fuera | 7,2 °/s² | **5,5 °/s²** | — |
| Pitch en el looping | 39,0 °/s | **38,9 °/s** continuo | — |
| Velocidad | 8,9–13,0 m/s | 6,9–13,5 m/s | — |

### Rendimiento

Instancing en todo lo repetido (37 InstancedMesh, ~28.700 instancias,
incluidas ~5–6 mil tarjetas de hojas de copa), sin sombras dinámicas y
con calidad adaptativa que recorta primero partículas (polen, polvo,
hojas, luciérnagas), después densidad de hojas de copa, hierba, campos
y juncos, y nunca la estructura. La brizna y el pétalo laminares
sustituyen a cono y esfera con muchos menos triángulos, lo que compensa
las tarjetas. El framerate real en Quest queda por validar en el
visor; primeros sospechosos si baja: overdraw con alphaTest de tarjetas
de hojas cerca de cámara en estéreo y planos aditivos (rayos, niebla,
polen) mirando al sol. Si hay tirones, bajar tarjetas cercanas o el
recorte de nivel 1 antes que tocar estructura.

## Cómo probarlo

### En Meta Quest 3

1. Publica el repo en GitHub Pages (Settings → Pages → Deploy from a branch,
   `main`, `/ (root)`).
2. En el navegador de las Quest abre `https://elthamare.github.io/Abeja-en-apuros/`.
3. Pulsa **«Entrar en VR»**. Juega sentado.

WebXR exige HTTPS: GitHub Pages lo da; en local hay que servir por HTTPS o
usar un túnel.

### En escritorio (sin visor)

Sirve la carpeta con cualquier servidor estático y abre `index.html`:

```sh
python3 -m http.server 8000
# abre http://localhost:8000 y pulsa «Probar en pantalla»
```

Arrastra con el ratón para mirar alrededor. No se puede abrir con `file://`
porque los módulos JS necesitan servidor.

## Tecnología

- WebXR + Three.js 0.160.0 desde CDN (jsdelivr) con importmap, sin build.
  **Nota:** al cargar Three.js desde CDN hace falta conexión; si se quiere
  offline/PWA habrá que vendorizar la librería en el repo.
- Módulos: `js/main.js` (rig, VR, mandos, bucle, checkpoints por hito),
  `js/abeja.js`, `js/prado.js` (zona base y viento), `js/insectos.js`,
  `js/camino.js` (viaje e hitos), `js/terreno.js` (altura del suelo),
  `js/pintura.js` (bolas y manchas), `js/sonido.js`. Todo procedural,
  sin assets ni archivos de audio.
- Rendimiento: instancing para flores/hierba/rocío, sin sombras dinámicas,
  niebla cálida para limitar distancia de dibujo.

## Siguiente

Avispas en el prado, indicadores de amenaza frontales, 3 impactos de
vida, puntuación y punto de control por bioma.

## Mejora gráfica V1 (ambiente y pelaje)

- **Ambiente en el aire:** polen con deriva y brillo al contraluz (shader de
  puntos), rayos de luz volumétricos falsos con polvo brillando dentro,
  bancos de niebla baja derivando sobre el suelo además de la niebla de
  distancia, y destellos de rocío que parpadean según el ángulo cámara-sol.
- **Reflejos:** envMap procedural de atardecer (canvas equirectangular, sin
  HDR externo) aplicado a materiales PBR: rocío con clearcoat, ojos con
  clearcoat, alas iridiscentes, pétalos con brillo especular y gradiente
  base→punta.
- **Pelo de la abeja con shader:** pelaje por *shell texturing* (capas
  concéntricas recortadas por hash procedural): tórax denso dorado, bandas
  del abdomen y cabeza con pelo corto; el viento de vuelo lo peina hacia
  atrás en el vertex shader según la velocidad.
- **Realismo:** tonemapping ACES, cielo con nubes suaves teñidas, suelo con
  textura procedural, hierba instanciada con viento en vertex shader y
  variación de color, flores con variación por pétalo.
- **Rendimiento Quest 3:** todo instancing/shaders baratos, sin sombras
  dinámicas. Calidad adaptativa: si el framerate baja de ~55 fps se recortan
  primero polen/polvo, luego rayos/bancos/destellos; se recupera solo si
  vuelve a ir sobrado. Riesgos a vigilar en el visor: overdraw de los
  planos aditivos de rayos/niebla y las capas de pelaje de cerca.
