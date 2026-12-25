# Abeja en apuros 🐝

Juego VR para Meta Quest 3: vuelo sobre raíles montado en una abeja, a escala
de insecto. Disfruta del vuelo y, en versiones siguientes, dispara flechas de
colores a los bichos de cada bioma.

## Estado: prototipo V0 (solo vuelo)

- Prado al atardecer con flores como árboles, hierba como bosque, rocío y polen.
- Circuito coreografiado con giros suaves, picado, subida y un looping completo.
- Mirada libre sentado; abeja siempre visible bajo ti como referencia.
- Anti-mareo: roll anticipado en giros y viñeta suave en maniobras fuertes.
- Zumbido de alas al despegar y al completar cada vuelta.
- Sin enemigos ni disparos todavía: V0 valida sensación, piruetas y mareo.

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

## Siguiente (V1)

Disparos con dos manos (un color por mano), avispas en el prado, indicadores
de amenaza frontales, 3 impactos de vida, puntuación y punto de control.
