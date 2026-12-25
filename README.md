# Abeja en apuros 🐝

Juego VR para Meta Quest 3: vuelo sobre raíles montado en una abeja, a escala
de insecto. Disfruta del vuelo y, en versiones siguientes, dispara flechas de
colores a los bichos de cada bioma.

## Estado: primera versión de vuelo (sin enemigos todavía)

- Prado al atardecer a escala insecto: flores como árboles, hierba como
  bosque, rocío, polen y escenografía gigante (ver abajo).
- Circuito ovalado enorme y tranquilo: dos rectas largas, curvas de radio
  58 m, un picado suave y una sola pirueta protagonista, el looping, con
  aproximación y salida rectas. Vuelta de ~743 m, algo más de un minuto.
- Mirada libre sentado; abeja siempre visible bajo ti como referencia.
- Anti-mareo: banking físico anticipado y viñeta suave en el looping.
- Zumbido de alas al despegar y al completar cada vuelta.
- Sin enemigos ni disparos todavía: esta versión valida sensación y mareo.

### Vuelo simplificado y auditoría de tirones

El circuito anterior tenía demasiados giros y quedaban tirones. Ahora hay
muy pocos: ningún cambio de signo de curvatura, transiciones tipo clotoide
(gaussiana σ=9 m sobre el arco), marcos por transporte paralelo, banking
físico suavizado (σ=13 m, anticipado 9 m) e interpolación C1 entre
muestras (Hermite + squad) para que la velocidad angular no salte.

Auditoría numérica fotograma a fotograma a 72 Hz integrando la velocidad
real, picos en todo el circuito incluido el cierre (antes → después):

| Magnitud | Antes | Después | Límite |
|---|---|---|---|
| Yaw fuera del looping | 32,1 °/s | **12,0 °/s** | ≤20 |
| Pitch fuera del looping | 17 °/s | **5,6 °/s** | ≤15 |
| Roll (variación) | 12,9 °/s | **4,7 °/s** | ≤8 |
| Inclinación máxima | 23,7° | **14,9°** | — |
| Aceleración longitudinal | 1,8 m/s² | **1,12 m/s²** | ≤1,2 |
| Aceleración lateral | 5,2 m/s² | **2,58 m/s²** | — |
| Aceleración angular fuera | 117 °/s² | **7,2 °/s²** | — |
| Pitch en el looping | 63 °/s | **39,0 °/s** continuo | — |
| Velocidad | 7,8–14,7 m/s | 8,9–13,0 m/s | — |

### Escenografía y suelo

- **12 árboles grandes** (38–52 m) con tronco de corteza procedural, ramas
  y copa irregular de bolas con variación de verde; uno con manzanas junto
  a la casa. Todo instancing (troncos, ramas y copas: 3 draws).
- **Casa de campo** junto a la recta este: muros con entramado, tejado de
  tejas a dos aguas, ventanas cálidas encendidas, puerta con porche y
  chimenea con humo suave que sube y deriva.
- **Cobertizo de madera** en la recta oeste (se pasa sobre su borde):
  portón, rueda de carro apoyada, pala, cubo gigante y leña apilada.
- Sendero de tierra de la puerta a la verja cruzando bajo el vuelo, ramal
  al cobertizo, valla de jardín, macetas y regadera gigante.
- **Suelo mejorado:** textura 1024 con miles de briznas dibujadas, tréboles,
  tierra y piedrecillas; hierba instanciada subida a 6.200 briznas con
  viento, concentrada cerca del recorrido; 260 piedras con musgo (18
  peñascos de referencia), 650 tréboles, 520 hojas caídas bajo los árboles
  y un charco con reflejo del cielo y nenúfares.
- Pasillo de vuelo libre: flores y piedras grandes se colocan fuera del
  óvalo; oclusión falsa con discos suaves bajo lo grande, sin sombras
  dinámicas. Calidad adaptativa intacta (recorta partículas primero,
  hojas/tréboles al final).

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
- Módulos: `js/main.js` (rig, VR, bucle), `js/abeja.js`, `js/prado.js`,
  `js/camino.js`, `js/sonido.js`. Todo procedural, sin assets ni archivos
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
