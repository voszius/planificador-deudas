# 💸 Mis finanzas — tablero personal

Un tablero web para ver de un vistazo tus deudas, tarjetas, cuentas, presupuesto y gastos. Funciona en el navegador, sin servidor propio ni base de datos: todo sale de unos archivos CSV que tú llenas.

Viene con **datos de ejemplo inventados**, para que veas cómo se ve antes de poner los tuyos.

## Qué muestra

- 💰 **Dónde tienes la plata:** saldo por banco, billetera, efectivo e inversión.
- 🎯 **Presupuesto del mes:** bolsas de gasto con su tope, cuánto llevas y cuánto te queda.
- 🪐 **Universo financiero:** tu dinero es una estrella y cada deuda un planeta, en 3D y con interacción.
- 💳 **Tarjetas de crédito:** cupo, uso y alerta si pasas del 30%, el límite recomendado para cuidar tu puntaje.
- 📉 **Lo que debes:** cada deuda con saldo, pago mínimo, fecha límite y tasa.
- 📊 **Gastos:** mes a mes, por semana, por categoría, mapa de calor diario y variación entre meses.
- ⏳ **Compras diferidas**, 🧾 **movimientos con buscador** y 📨 **facturas**.

## Cómo usarlo

1. Descarga o clona este repositorio.
2. Abre una terminal en la carpeta y ejecuta:
   ```bash
   python -m http.server 8000
   ```
3. Entra a `http://localhost:8000` en tu navegador.

> Si abres `index.html` con doble clic, no carga: el navegador bloquea la lectura de los CSV desde archivos locales. Usa el paso 2.

También lo puedes publicar gratis con **GitHub Pages**: en *Settings → Pages*, elige la rama `main` y la carpeta raíz.

⚠️ **Si publicas tu tablero, cualquiera con el enlace verá tus datos.** Para tus cifras reales, úsalo solo en tu computador o en un repositorio privado.

## Tus datos (carpeta `data/`)

Cambia cada CSV por los tuyos. Usa las mismas columnas, fechas en formato `AAAA-MM-DD` y valores sin puntos ni signo `$` (por ejemplo, `1500000`).

| Archivo | Columnas | Para qué |
|---|---|---|
| `saldos.csv` | cuenta, banco, saldo, fecha_corte | Plata en cada cuenta, billetera o efectivo |
| `deudas.csv` | producto, banco, saldo, pago_minimo, fecha_limite, tasa_ea, estado, notas | Cada deuda. Con saldo 0 aparece como pagada |
| `cupos.csv` | clave, tarjeta, banco, red, ultimos, cupo, tema | Tus tarjetas. `clave` debe aparecer en el `producto` de su deuda (p. ej. `2222` y `Tarjeta Visa *2222`). `red`: VISA, MASTERCARD o AMEX. `tema`: negra, oro, dorada, azul, morada o carbon |
| `tarjetas.csv` | id, fecha, tarjeta, comercio, categoria, valor, n_cuotas | Movimientos de las tarjetas. Los pagos y devoluciones van en negativo |
| `cuentas.csv` | fecha, valor, categoria, detalle | Movimientos de las cuentas de ahorro: entradas en positivo, salidas en negativo. En las compras con débito, `categoria` = `Compras con débito` y `detalle` = la categoría del gasto |
| `presupuesto_mes.csv` | tipo, bolsa, monto, categorias | `tipo`: Ingreso, Cuota, Presupuesto, Meta o Excluir. En `categorias` van las que cuentan en esa bolsa, separadas por `\|` |
| `presupuesto_excluir.csv` | id | Movimientos de tarjeta (por `id`) que no quieres contar en el presupuesto |
| `deuda_mes.csv` | mes, total, tarjetas, creditos | Lo que debías al cierre de cada mes (`AAAA-MM`) |
| `facturas.csv` | fecha, comercio, categoria, valor, origen | Facturas electrónicas (opcional) |

### Categorías especiales

Estas categorías no cuentan como gasto propio:

- Pagos y costos de deuda: `Pago a la tarjeta`, `Intereses`, `Cuota de manejo`, `Comisiones`, `Avance`, `Refinanciación`, `Devolución`.
- `Gasolina empresa` y `Favor (te lo devuelven)`: para compras que alguien te va a reembolsar.

## Personalizar

- **Tu nombre en las tarjetas:** cambia `TITULAR` al inicio del `<script>` de `index.html`.
- **Colores de bancos:** objeto `AC_COLOR` en `index.html`.
- **Íconos de categorías:** objetos `CAT_ICON` y `PR_IC`.

## Archivos

```
index.html     página, estilos y cálculos
dash-lite.js   motor: lee los CSV, calcula y dibuja
nova.js/.css   universo 3D, mapa de calor y efectos
d3.min.js      librería de gráficas D3 v7 (licencia ISC)
data/          tus CSV (de ejemplo al inicio)
```

## Privacidad

Todo corre en tu navegador. No hay servidor, cuentas ni rastreo, y tus datos no salen de tu computador a menos que tú publiques la carpeta.

## Licencia

MIT. Úsalo, cámbialo y compártelo libremente.
