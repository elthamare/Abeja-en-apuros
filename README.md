# Abeja en apuros 🐝

Juego VR para Meta Quest 3: vuelo sobre raíles montado en una abeja, a escala
de insecto. Disfruta del vuelo y, en versiones siguientes, dispara flechas de
colores a los bichos de cada bioma.

## Estado: zona base ampliada (sin enemigos todavía)

La zona del prado es la base de todos los biomas siguientes, así que esta
versión la deja completa y viva:

- **Viaje de ~3 minutos** (2.326 m, vuelta auditada de 182 s, el triple
  que el óvalo anterior): sales junto a la casa del prado, haces el
  looping, rodeas la **casa de piedra**, pasas sobre el **molino** de
  aspas girando, de perfil junto al **tractor** rojo con remolque de
  heno, junto al **cobertizo** y sobre el **estanque con puente**, y
  vuelves a casa. Cada hito es un checkpoint: zumbido, campanita y
  cartel con su nombre al pasar.
- **Viento presente en toda la zona**, con dirección dominante al
  noreste, oleadas que viajan por el prado y ráfagas suaves periódicas:
  hierba (9.800 briznas), flores con tallo flexible (230), copas de los
  34 árboles, juncos, campos de trigo/lavanda/girasoles, ropa tendida,
  humo de chimeneas y del tractor inclinado, polen y hojas llevadas por
  el aire. Todo en shaders instanciados con uniformes compartidos.
- **Insectos amigables** durante el recorrido (`js/insectos.js`):
  12 mariposas entre flores, 6 libélulas sobre el estanque y el charco,
  3 abejas compañeras que vuelan un tramo contigo y se alejan,
  26 mariquitas paseando, 8 saltamontes que saltan al pasar cerca y
  240 luciérnagas al atardecer, con grillos muy bajitos de fondo.
- Escenografía cosida con senderos y vallas: dos casas, molino con
  sacos de grano, tractor con faros encendidos, cobertizo, estanque con
  puente de madera, nenúfares, lotos y ondas, campos, colinas lejanas
  que cierran la zona y oclusión falsa sin sombras dinámicas.
- Mirada libre sentado; abeja siempre visible bajo ti como referencia.
- Anti-mareo: banking físico anticipado y viñeta suave en el looping.
- Sin enemigos ni disparos todavía: esta versión valida la zona base.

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
| Roll (variación) | 4,7 °/s | **5,7 °/s** | ≤8 ✓ |
| Inclinación máxima | 14,9° | **11,7°** | — |
| Aceleración longitudinal | 1,12 m/s² | **1,03 m/s²** | ≤1,2 ✓ |
| Aceleración lateral | 2,58 m/s² | **2,27 m/s²** | — |
| Aceleración angular fuera | 7,2 °/s² | **5,5 °/s²** | — |
| Pitch en el looping | 39,0 °/s | **38,9 °/s** continuo | — |
| Velocidad | 8,9–13,0 m/s | 6,9–13,5 m/s | — |

### Rendimiento

Instancing en todo lo repetido (32 InstancedMesh, ~19.600 instancias),
sin sombras dinámicas y con calidad adaptativa que recorta primero
partículas (polen, polvo, hojas, luciérnagas), luego rayos/niebla y
campos. La escena tiene ~400 mallas dibujables en total, pero la niebla
y el frustum culling dejan solo una parte en pantalla; el framerate real
en Quest queda por validar en el visor, y el primer sospechoso si baja
es el overdraw de planos aditivos (rayos, niebla, polen) mirando al sol.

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
- Módulos: `js/main.js` (rig, VR, bucle, checkpoints por hito),
  `js/abeja.js`, `js/prado.js` (zona base y viento), `js/insectos.js`,
  `js/camino.js` (viaje e hitos), `js/sonido.js`. Todo procedural, sin assets ni archivos
  de audio.
- Rendimiento: instancing para flores/hierba/rocío, sin sombras dinámicas,
  niebla cálida para limitar distancia de dibujo.

## Siguiente

Disparos con dos manos (un color por mano), avispas en el prado, indicadores
de amenaza frontales, 3 impactos de vida, puntuación y punto de control.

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
