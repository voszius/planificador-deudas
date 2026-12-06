# Planificador para salir de deudas

[![Captura](og.png)](https://voszius.github.io/planificador-deudas/)


Planificador **gratis** para salir de deudas, hecho para Colombia (pesos COP, tasas mensuales o efectivas anuales).

👉 **Úsalo aquí:** https://voszius.github.io/planificador-deudas/

Anota tus deudas y cuánto puedes pagar al mes. El planificador te muestra cuándo quedas libre, cuánto pagas en intereses y en qué orden conviene pagar, comparando tres caminos:

- **Avalancha:** todo el dinero extra va primero a la deuda con la tasa más alta. Es la que menos intereses cobra.
- **Bola de nieve:** todo el dinero extra va primero a la deuda más pequeña. Cuesta un poco más, pero cierras deudas rápido y eso motiva.
- **Solo mínimos:** pagas el mínimo de cada deuda. Sirve como punto de comparación.

## Privacidad

Tus datos se quedan en tu celular. Nada se envía a ningún servidor. Se guardan solo en el `localStorage` de tu navegador, y con **Limpiar todo** los borras. No hay cookies, analítica, rastreadores, CDN ni dependencias externas. Después de la primera visita funciona sin internet.

## Qué hace

- Agregar, editar y quitar deudas: nombre, saldo, tasa (**Mensual % mes** o **Efectiva anual % EA**) y pago mínimo.
- La tasa EA se convierte a mensual con `(1 + EA)^(1/12) − 1`. Por ejemplo, 26,82 % EA ≈ 2 % mensual.
- Revisa que tu presupuesto cubra la suma de los mínimos y te dice cuánto falta si no alcanza.
- Para cada estrategia muestra los meses hasta quedar libre, la fecha, los intereses totales, el total pagado y el ahorro frente a pagar solo los mínimos. La más barata aparece marcada como recomendada.
- Muestra el orden de pago con el mes en que se salda cada deuda.
- Incluye un gráfico SVG del saldo total en el tiempo (con alternativa de texto y navegación con teclado) y una tabla mes a mes.
- Puedes cargar un ejemplo para probar.
- Más abajo: [tablero de finanzas personales](tablero/) con datos de ejemplo.

### Cómo se calcula cada mes

1. A cada saldo se le suma el interés del mes.
2. Se paga el mínimo de cada deuda, sin pasarse del saldo.
3. Lo que sobra del presupuesto va a la deuda prioritaria. Si esa queda en cero, el resto pasa a la siguiente.
4. El presupuesto se mantiene igual cada mes, así que las cuotas que se liberan se suman al ataque.

Si después de 600 meses (50 años) no has terminado, el planificador te lo dice: significa que los pagos no alcanzan a cubrir los intereses.

> Es una herramienta educativa. Los resultados son estimados: suponen tasas y pagos constantes, y tu banco puede calcular distinto (seguros, cuotas de manejo, días exactos).

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | La página |
| `styles.css` | Estilos (colores y fuentes en variables al inicio) |
| `calc.js` | Lógica pura: simulación, conversión de tasas y validación (`window.Calc` en el navegador, `module.exports` en Node) |
| `app.js` | Interfaz, gráfico, tabla y guardado local |
| `test.js` | Pruebas con `node:assert` |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Uso sin conexión e instalación en el celular |
| `tablero/` | Tablero "Mis finanzas" con datos de ejemplo |

## Desarrollo

No hay que instalar nada ni compilar.

```bash
node test.js                 # corre las pruebas
python3 -m http.server 8000  # y abre http://localhost:8000
```

## Licencia

[MIT](LICENSE) © 2026 Kevin Prado

Hecho con Grok y Claude.
