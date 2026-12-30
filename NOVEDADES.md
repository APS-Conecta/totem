<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Novedades de Tótem

## 0.8.0 - 2026-12-30

### Después de actualizar

- Recarga las pantallas y las páginas de Tótem que estén abiertas. Hasta entonces siguen con la versión anterior.

### «Atender»

- Si llamas y la persona no viene, usa «Saltar». El turno queda guardado y tu ventanilla queda libre para el siguiente.
- Con la ventanilla libre, «Saltar» aparta el turno que sigue, sin llamarlo.
- Los turnos que saltas quedan en «Saltados» hasta el fin del día, con los minutos que han pasado. Los ven todas las ventanillas que atienden esa unidad.
- Cuando la persona vuelva, usa «Llamar» al lado de su turno. Tu ventanilla tiene que estar libre. La pantalla lo anuncia como cualquier otro llamado.
- «No se presentó» sigue igual: cierra el turno que llamaste, y ese turno no se puede volver a llamar.
- «Cambiar ventanilla» tiene ahora el color de «Iniciar atención» y un ícono de dos flechas.

### La pantalla

- Los llamados aparecen de a uno. Mientras la voz dice un turno, ese turno sigue en grande. Cada uno está en grande seis segundos o más, también sin sonido.
- Los llamados que esperan aparecen en «Enseguida», sobre «Últimos llamados». Se ven hasta tres.
- La voz dice cada llamado dos veces. Si al terminar la primera vez ya espera otro, pasa a ese.

### «Unidades y ventanillas»

- Cada ventanilla tiene su propio editor. Tócala en su unidad para cambiar su nombre o sus unidades, o para eliminarla.
- «Pertenece a» muestra todas las unidades. Para cambiar una ventanilla de unidad, elige la otra y guarda.
- La ventanilla deja entonces la unidad anterior. Si debe seguir atendiéndola, márcala en «También atiende» antes de guardar.
- El editor de una unidad ya no muestra sus ventanillas.

### «Estadísticas»

- Un turno saltado que nadie volvió a llamar cuenta como «No se presentó» si se había llamado, y como «Sin atender» si no.

### El menú

- Ya no tiene «Abrir tótem». Para abrir un tótem, usa su botón «Abrir» en «Tótems».

## 0.7.0 - 2026-12-28

### Después de actualizar

- Recarga los tótems, las pantallas y las páginas de Tótem que estén abiertas. Hasta entonces siguen con la versión anterior.

### El tótem

- Una unidad que ya entregó todos los turnos de su «Cupo diario» aparece en gris, con un candado y «Hoy no quedan turnos. Vuelve mañana», y no se puede elegir. Al día siguiente vuelve a ofrecer turnos sola.
- Una dirección que no es de ningún tótem dice «Este tótem no existe» y envía al paciente a SOME. Cuando alguien crea ese tótem, empieza a funcionar solo.

### La pantalla

- Si la app Tótem está desactivada, arriba dice «Sin conexión» y los llamados siguen a la vista. Antes decía que la pantalla no existe.

### «Unidades y ventanillas»

- Ya no hay que eliminar una ventanilla para cambiarla de unidad. En el editor de su unidad, marca la otra en «También atiende», elígela en «Pertenece a» y guarda. Puedes hacerlo también mientras la ventanilla atiende un turno.
- La ventanilla aparece entonces en la otra unidad y sigue atendiendo las dos. Si ya no debe atender la anterior, desmárcala en «También atiende», en el editor de la otra unidad.
- «Pertenece a» aparece solo en una ventanilla que atiende más de una unidad.

### «Configuración»

- Si no se pudo eliminar una ventanilla, una pantalla o un tótem y su editor ya no está abierto, un mensaje dice qué no se eliminó. Lo mismo pasa con «Probar impresión» de un tótem.

## 0.6.0 - 2026-12-28

### Después de actualizar

- Recarga los tótems, las pantallas y las páginas de Tótem que estén abiertas. Hasta entonces siguen con la versión anterior, y «Ventanilla» puede mostrar una lista vacía.
- Si el navegador de una pantalla no permite el sonido por sí solo, la pantalla queda en silencio hasta que alguien la toca una vez, cada vez que se enciende. Ya no hay un botón que lo pida. Para que suene sin tocarla, ábrela con el comando que muestra su editor en «Sonido desde el encendido».
- Cada ventanilla pertenece a una sola unidad. Una ventanilla que atendía varias queda en la primera que se le asignó, y sigue atendiendo las demás. Para cambiarla de unidad, elimínala y agrégala en la otra.

### El tótem

- El inicio muestra una tarjeta por unidad, con su prefijo, su nombre, cuántos turnos esperan y hasta qué hora atiende.
- Una unidad fuera de su horario aparece en gris, con un candado y sus horas, y no se puede elegir. Se abre y se cierra sola.
- Arriba, el paciente ve en qué paso va: «Elige tu unidad», «Responde» o «Retira tu ticket».
- La pregunta de atención preferente tiene tres dibujos y dos respuestas del mismo tamaño, «Sí» y «No».
- Al final aparece el turno en grande, con tres dibujos de lo que sigue. El botón «Terminar» vuelve al inicio de inmediato.
- Un tótem sin unidades que ofrecer dice «Aún no hay unidades».
- El ticket que imprime el navegador muestra el turno completo y ya no deja un espacio en blanco arriba.
- En la suite, el tótem, el ticket y la pantalla dicen el nombre corto de tu centro.
- El tótem y la pantalla se ven claros también en un dispositivo en modo oscuro.

### La pantalla

- Arriba están el nombre del centro, la fecha y un reloj grande.
- El llamado actual muestra la unidad sobre su color, el turno y una flecha hacia la ventanilla.
- «Últimos llamados» muestra hasta seis turnos, cada uno con su ventanilla y la unidad de esa ventanilla.
- Cuando una ventanilla llama por otra unidad, la pantalla y la voz dicen también la unidad de la ventanilla: «Dirígete a ventanilla 1 de Sector Luna.».
- Antes del primer llamado del día dice «Espera aquí tu llamado», con tres dibujos de qué hacer.
- Si se corta la conexión, arriba dice «Sin conexión» y los llamados siguen a la vista.
- Una dirección que no es de ninguna pantalla dice «Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.».

### «Atender»

- «Ventanilla» ahora se llama «Atender» en el menú, y al lado dice cuántos turnos esperan.
- Para elegir tu ventanilla ves cada unidad con sus turnos en espera, la espera más larga y los próximos turnos. Cada ventanilla dice «Libre» o qué turno atiende.
- Con tu ventanilla elegida, ves en una sola página el turno, la lista de espera completa y los tres últimos turnos de la ventanilla.
- También ves cuántos turnos atendió hoy la ventanilla y cuántos no se presentaron.
- Antes de llamar, ves qué turno sigue, cuánto ha esperado y por qué le toca.

### «Unidades y ventanillas»

- «Unidades» y «Ventanillas» son una sola sección. Cada unidad muestra sus ventanillas.
- El botón «+ Ventanilla» de una unidad le agrega una ventanilla al instante, con el primer número libre.
- Cada unidad puede tener su propia «Ventanilla 1».
- En «También atiende» eliges a qué otras unidades ayuda una ventanilla.
- El editor de una unidad muestra su tarjeta del tótem, que cambia mientras escribes.
- El editor ofrece ocho colores en los que el texto se lee bien. Puedes elegir otro, y el editor te dice si el texto no se lee.
- El nombre de una unidad puede tener hasta 60 caracteres. El tótem, la pantalla y el ticket lo muestran completo.
- En un centro nuevo, el comando `occ totem:first-setup` crea una unidad por sector con su «Ventanilla 1», una pantalla y un tótem. Funciona una sola vez, y solo si Tótem está vacío.

### «Pantallas» y «Tótems»

- Cada pantalla y cada tótem tiene una vista en pequeño, con los mismos llamados o las mismas unidades que muestra de verdad. La vista no suena ni se puede tocar.
- Al lado están su dirección y los botones «Editar», «Abrir» y «Copiar dirección».
- El editor de una pantalla tiene «Sonido desde el encendido», el comando que la abre en Chrome con sonido desde el comienzo.
- En las secciones de «Configuración», el botón de guardar muestra que está trabajando y no envía dos veces lo mismo.
- Si no se pudo guardar, lo que escribiste sigue en el editor. Si ya lo cerraste, un mensaje dice qué no se guardó.

### «Estadísticas»

- Los conteos aparecen también en gráficos: una columna por día en la semana y en el mes, y una barra por unidad.
- Cada columna y cada barra se divide en atendidos, no se presentó y sin atender.
- Los sectores aparecen aparte de las otras unidades.

### En todas las páginas

- Cada página empieza con el indicador de carga de Nextcloud. Si no ha cargado en 20 segundos, una línea dice que «Tótem» no se pudo cargar y qué hacer.
- Las páginas del personal usan todo el ancho de la ventana. En el teléfono, el menú está siempre a la vista, sobre la sección.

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
