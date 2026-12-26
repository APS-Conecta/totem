<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Novedades de Tótem

## 0.5.2 - 2026-12-19

Sin cambios visibles.

## 0.5.1 - 2026-12-19

- Los textos del tótem, la ventanilla, la pantalla de sala, la configuración y «Estadísticas» tratan de «tú», también en el llamado con voz.
- Si dos personas crean al mismo tiempo una unidad con el mismo nombre, la segunda ve «Ya existe una unidad con ese nombre.» en vez de un error.

## 0.5.0 - 2026-12-08

- El tótem y la pantalla de sala usan los colores y las letras de la suite, y el ícono de la aplicación es nuevo.
- En el tótem, cada paciente empieza en la primera página de unidades.
- Un doble toque al volver al inicio del tótem ya no elige una unidad por error, y un aviso para un paciente ya no aparece en la pantalla del siguiente.
- El número del turno cabe completo en el tótem y en la pantalla de sala, también con un prefijo de cuatro letras.
- Dos «Llamar siguiente» al mismo tiempo en una ventanilla ya no la dejan sin turno.
- Un turno llamado justo cuando se elimina su ventanilla vuelve a la espera.
- Después de un corte de conexión, la pantalla de sala anuncia solo el llamado más nuevo, en vez de todos los que ocurrieron mientras tanto.
- Si el sonido de la pantalla de sala se detiene, vuelve a aparecer el botón para activarlo.
- La voz que eliges para una pantalla queda lista antes del primer llamado. Una frase que falla ya no deja sin voz a los avisos siguientes, y la voz carga también con una conexión lenta.
- Una ventanilla no puede tomar el nombre de otra, y un tótem, una pantalla o una ventanilla necesitan un nombre con alguna letra o número.
- Un tótem o una pantalla que comparte su nombre con otro vuelve a guardar sus cambios de impresora, unidades, volumen o voz.
- Si la impresora de un tótem no recibe un ticket, el registro del servidor dice qué dirección se intentó.

## 0.4.0 - 2026-11-01

- La ventanilla conserva el turno que tiene llamado o en atención cuando cambia el día: puedes llamarlo de nuevo o cerrarlo.
- La pantalla de sala empieza vacía cada día. Antes dejaba a la vista el último llamado del día anterior.
- La voz dice el nombre completo de una ventanilla cuando su número también está en el nombre de otra. Antes «Sector 2 Box 1» se anunciaba como «ventanilla 2».
- Un doble toque sobre una unidad del tótem ya no responde por el paciente la pregunta de atención preferente.
- Dos llamados al mismo tiempo ya no dejan dos turnos en una ventanilla, y dos pacientes al mismo tiempo ya no pasan el «Cupo diario» de una unidad.
- Mientras el sonido de la pantalla de sala está sin activar, los llamados se muestran sin sonar. Al activarlo ya no suenan todos los atrasados.
- En una pantalla sin voz, los tonos de los llamados seguidos suenan uno después de otro.
- Si la voz incluida no carga, la pantalla de sala lo intenta de nuevo sola.
- «Probar aviso» usa la voz incluida también cuando la aplicación está instalada en otra carpeta del servidor.
- Una pantalla de sala encendida por mucho tiempo ya no ocupa cada vez más memoria.
- Un tótem o una pantalla puede usar el nombre que otro dejó libre.

## 0.3.0 - 2026-10-25

Primera versión firmada.

- El paciente saca su turno en el tótem, preferente o general.
- La pantalla de sala anuncia el llamado con las voces en español incluidas en el paquete, sin red.
- La ventanilla muestra un botón principal que sigue el estado del turno: «Llamar siguiente», «Iniciar atención» y «Finalizar atención». Con un turno llamado muestra también «Llamar de nuevo» y «No se presentó».
- «Estadísticas» cuenta los tickets por día, semana o mes.
- Tótem entra a la suite como aplicación opcional del asistente, desactivada por omisión.
