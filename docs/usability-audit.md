# Auditoría de usabilidad de la web

Recorrido del 2026-12-14 por la app web como alguien que no conoce hackOS:
participante, representante de empresa, juez, voluntariado y organización. Es un
plan para priorizar, no una descripción del sistema: las reglas de diseño viven en
[`DESIGN.md`](./DESIGN.md) y la navegación en [`navigation.md`](./navigation.md).

| Sección | Contenido |
|---|---|
| [1. Resumen](#1-resumen) | Los problemas por orden de prioridad |
| [2. Los seis peores](#2-los-seis-peores) | Detalle, captura, prueba ciega y propuesta |
| [3. Prioridad media](#3-prioridad-media) | Frenan o desorientan, pero la tarea sale |
| [4. Prioridad baja](#4-prioridad-baja) | Pulido |
| [5. Decisiones pendientes](#5-decisiones-pendientes) | Lo que hay que elegir antes de programar |
| [6. Lo que ya funciona](#6-lo-que-ya-funciona) | Patrones que conviene conservar y reutilizar |
| [7. Método y límites](#7-método-y-límites) | Cómo se hizo y qué no demuestra |

## 1. Resumen

El patrón que se repite: la app enseña **datos y controles** pero no dice **en qué
estado está la persona ni qué le toca hacer**. Los otros dos son acciones
principales escondidas tras un icono y varios nombres para una misma cosa.

Esfuerzo: **S**, menos de un día; **M**, de uno a tres días; **L**, más.

| N.º | Actor | Problema | Esfuerzo | Historia |
|---|---|---|---|---|
| [1](#p1) | Juez | «Enviar evaluación» cierra el turno de un equipo sin ninguna nota y sin avisar | S | H36, H44 |
| [2](#p2) | Organización | Un aviso con los valores por defecto sale «En directo» y no llega a nadie | S | H50 |
| [3](#p3) | Juez | La sala arranca en pausa y nada lo dice: los equipos no se llaman solos | S | H29, H35 |
| [4](#p4) | Participante | Inicio no dice si tienes plaza, qué toca ahora ni que te están llamando | M | H12, H20, H38, H47 |
| [5](#p5) | Mentoría | Ve las peticiones de ayuda, pero no puede atenderlas ni sabe por qué | S | H61, H66 |
| [6](#p6) | Organización | Aceptar a alguien y enviar la decisión dependen de dos iconos sin texto | S | H14 |
| [7](#p7) | Empresa, juez | «Evaluación en vivo», «Evaluación», «Evaluaciones» y «Gestión de colas» no se distinguen | S | H29, H36, H40, H46 |
| [8](#p8) | Empresa | Su empresa está en «Empresas», y volver atrás recarga la misma página | S | H73 |
| [9](#p9) | Organización | Los permisos se listan con nombres técnicos en inglés | M | H8 |
| [10](#p10) | Todos | El punto de ayuda y la acreditación tienen varios nombres cada uno | M | H22, H28, H61-H67 |
| [11](#p11) | Organización | «Gestión de colas» abre vacía aunque haya equipos esperando | S | H29, H35, H40 |
| [12](#p12) | Todos | «Guardado» aparece en formularios que nadie ha tocado | M | H12, H20, H36 |
| [13](#p13) | Solicitante | «Proyectos» es una página sin salida hasta que hay galería | S | H18 |
| [14](#p14) | Empresa | El reto publicado parece un formulario roto | S | H44 |
| [15](#p15) | Empresa | Los jueces se añaden con «Añadir externo» | S | H46 |
| [16](#p16) | Empresa | El panel de evaluación muestra claves internas y texto en inglés | S | H44 |
| [17](#p17) | Voluntariado | Las pantallas vacías piden hacer algo para lo que no tiene permiso | S | H25, H26 |
| [18](#p18) | Voluntariado | Asignar una acreditación se llama «Registrar entrada» | S | H22, H24 |
| [19](#p19) | Organización | La apertura de la galería vacía no dice qué ocurre | S | H17 |
| [20](#p20) | Juez | Al terminar la cola, la sala sigue pidiendo otro equipo | S | H40 |
| [21](#p21) | Juez | En el móvil, el botón del menú tapa el selector de sala | S | H36 |
| [22](#p22) | Organización | Invitar a alguien está dentro de «…» en Usuarios | S | H10 |
| [23](#p23) | Organización | Crear una empresa pide la URL del logo antes que el archivo | S | H43, H44 |
| [24](#p24) | Todos | Textos sueltos sin traducir o repetidos | S | H7 |

**Orden recomendado:** primero 1, 2, 3, 5 y 6, porque son pequeños y evitan errores
reales durante el evento. Después 4, el que más cambia la primera impresión. Luego
7, 8 y 10 juntos, porque son una sola decisión de vocabulario.

## 2. Los seis peores

Cada uno se enseñó en capturas a un agente sin contexto del proyecto, con una
tarea y preguntas abiertas que no mencionaban el problema.

<a id="p1"></a>

### 1. Una evaluación vacía cierra el turno del equipo

- **Pantalla:** `/judging`, con un equipo en la sala. H36, H44. Esfuerzo **S**.
- **Qué confunde:** «Enviar evaluación» es el botón más visible en cuanto entra el
  equipo, antes de «Empezar». Pulsarlo envía la evaluación sin notas, da el equipo
  por evaluado y vacía la pantalla. La API solo exige los criterios obligatorios y
  un criterio nuevo nace como opcional, así que lo normal es que no exija nada.
- **Prueba ciega:** «No sé si me dejaría enviarla incompleta, si daría error o si
  enviaría sin puntuaciones. Tampoco sé si después puedo editarla.»
- **Propuesta:** si falta alguna nota o no se ha pulsado «Empezar», confirmar con
  `AlertModal` y la lista de criterios sin puntuar. Crear los criterios de
  evaluación como obligatorios por defecto. Mientras el equipo se prepara, dejar
  «Empezar» como única acción principal.

![Evaluación sin puntuar con «Enviar evaluación» activo](./audits/images/usability/judge-submit-empty.png)

<a id="p2"></a>

### 2. Un aviso «En directo» que nadie recibe

- **Pantalla:** `/announcements`, «Nuevo aviso». H50. Esfuerzo **S**.
- **Qué confunde:** «Enviar notificación a las personas» viene apagado y «Mostrar en
  pantallas» viene en «No mostrar». Con título y mensaje ya se puede guardar. El
  aviso queda «En directo», pero no aparece en Inicio, la bandeja de entrada, el
  correo ni las pantallas. El formulario promete lo contrario: «Al publicarse
  aparece en la web, el móvil y las pantallas». La tabla añade «Aún no enviado»,
  que suena a que se enviará.
- **Prueba ciega:** creyó que el aviso era «visible para los participantes, en la web, el
  móvil y las pantallas», aunque vio señales contrarias. «¿Por qué el formulario dice
  que aparece en las pantallas y yo dejé "No mostrar"? Me parece contradictorio.»
- **Propuesta:** encender la notificación por defecto y no dejar guardar un aviso
  sin ningún destino. La frase de destinos debe nombrar solo los elegidos. Un aviso
  antiguo sin destino muestra «Sin destinatarios» en vez de «En directo».

![Aviso en directo y sin enviar](./audits/images/usability/announcement-live-unsent.png)

<a id="p3"></a>

### 3. La sala está en pausa y no lo dice

- **Pantalla:** `/judging`. H29, H35. Esfuerzo **S**.
- **Qué confunde:** las salas arrancan en pausa. Mientras lo están, el sistema no
  llama a nadie, pero la pantalla dice «Esperando al siguiente equipo». La única
  pista es un botón redondo con un triángulo, al lado de otros dos iconos sin
  texto. Al pulsarlo, el siguiente equipo se llamó solo.
- **Prueba ciega:** creyó que la sala estaba «en espera» y habría llamado a mano.
  Del botón dijo «quizá empezar o llamar al siguiente equipo, pero no lo tengo
  claro».
- **Propuesta:** con la sala en pausa, sustituir el estado vacío central por «Sala en
  pausa» y un botón principal «Reanudar», con `JudgingEmptyState`. El botón de la
  barra lleva texto mientras la sala está en pausa.

![Sala en pausa sin indicarlo](./audits/images/usability/judge-room-paused.png)

<a id="p4"></a>

### 4. Inicio no responde «¿y ahora qué?»

- **Pantalla:** `/event`, la primera tras iniciar sesión. H12, H20, H38, H47.
  Esfuerzo **M**.
- **Qué confunde:** todo el mundo ve lo mismo: una cuenta atrás sin decir de qué,
  los retos y los patrocinadores.
  - Quien acaba de crear la cuenta no ve si tiene plaza ni cómo pedirla. El botón
    «Solicitar plaza» solo está en la portada pública.
  - Quien tiene a su equipo llamado a una sala ve un punto rojo en el menú. La sala
    está en Proyectos, abajo a la derecha, en letra pequeña.
  - En pleno evento no se ve qué ocurre ahora ni después.
- **Prueba ciega:** «Nada en la página me dice qué toca hacer ahora ni dónde.» Sobre
  tener plaza: «No lo sé.» Sobre el reloj: «No indica de qué.»
- **Propuesta:** un bloque al principio con lo que le toca a esa persona, del más al
  menos urgente: equipo llamado y sala, plaza por confirmar, solicitud sin enviar o
  en revisión, proyecto sin entregar y su plazo. Debajo, «Ahora» y «Después» con
  las filas del Programa. La cuenta atrás dice qué termina. Los datos ya existen en
  Mis solicitudes, Mis proyectos y Programa.

![Inicio de una participante con el equipo en la puerta de la sala](./audits/images/usability/home-participant.png)

![Inicio de alguien que acaba de crear la cuenta](./audits/images/usability/home-applicant.png)

<a id="p5"></a>

### 5. Quien viene a ayudar no puede ayudar

- **Pantalla:** `/help-desk` y `/help-desk/requests/:id`, con rol de mentoría. H61,
  H66. Esfuerzo **S**.
- **Qué confunde:** hasta publicar su perfil, la persona ve la lista de peticiones
  sin el botón «Atender solicitud» y sin explicación. El ajuste está tras un
  engranaje, en otra página y con otro nombre: «Aparecer como mentor». Además, el
  detalle le habla como si la petición fuera suya: «Tu solicitud sigue abierta».
- **Prueba ciega:** «No veo ningún botón tipo "Voy para allá" o "Atender".» A si
  forma parte del equipo de apoyo: «No lo sé.»
- **Propuesta:** un `Alert` sobre la lista: «Publica tu perfil para atender
  solicitudes», con el botón que lleva a Mentoría. Mostrar el texto de «Tu
  solicitud» solo a quien la hizo.

![Detalle de una petición visto por una mentora](./audits/images/usability/mentor-request.png)

<a id="p6"></a>

### 6. Aceptar y comunicar, tras dos iconos

- **Pantalla:** `/applications/:id`, ficha de respuesta y Bandeja de salida. H14.
  Esfuerzo **S**.
- **Qué confunde:** en la ficha, decidir es un mazo entre nueve iconos iguales. En la
  Bandeja de salida, comunicar la oleada es un avión de papel junto al engranaje, y
  no se sabe a cuántas personas afecta. «Oleada» no se explica.
- **Prueba ciega:** seguridad del 35 % para aceptar y del 40 % para enviar. «No sé si
  enviaría solo a Iker o a todos los de la bandeja, y eso me da miedo.»
- **Propuesta:** botón «Decidir» con texto en la ficha y menú «…» para lo secundario
  (enlace, campos visibles, editar, exportar). En la Bandeja de salida, botón
  principal con texto y recuento: «Comunicar oleada 1 (12)». Ocultar las oleadas
  mientras solo haya una.

![Ficha con el menú de decisión abierto](./audits/images/usability/application-decide.png)

![Bandeja de salida](./audits/images/usability/application-outbox.png)

## 3. Prioridad media

<a id="p7"></a>

### 7. Cuatro nombres casi iguales para evaluar

- **Pantalla:** menú lateral, grupo «Evaluación en vivo». H29, H36, H40, H46.
  Esfuerzo **S**.
- **Qué confunde:** dentro están «Gestión de colas», «Evaluación» y «Evaluaciones». Las
  dos últimas se distinguen por una letra: una es la sala y la otra, los resultados.
- **Propuesta:** «Mi sala», «Colas» y «Resultados», con el mismo nombre en el menú y
  en el título de la página. Necesita decisión ([§5](#5-decisiones-pendientes)).

![Menú de evaluación abierto](./audits/images/usability/queue-overview.png)

<a id="p8"></a>

### 8. Mi empresa no parece mía

- **Pantalla:** `/enterprises/:id` como representante. H73. Esfuerzo **S**.
- **Qué confunde:** el menú dice «Empresas», en plural. «← Empresas» lleva a una lista
  que redirige a la misma ficha, así que el enlace parece roto.
- **Propuesta:** con una sola empresa, llamar al destino «Mi empresa» y no mostrar el
  enlace de vuelta. Con varias, todo queda como está.

![Ficha de empresa vista por su representante](./audits/images/usability/sponsor-company.png)

<a id="p9"></a>

### 9. Permisos en jerga

- **Pantalla:** `/permissions`, pestaña Permisos. H8. Esfuerzo **M**.
- **Qué confunde:** los títulos salen de la clave interna: «Users · Read»,
  «Applications · Confirm-override», grupos «users» e «invites». La descripción en
  español, debajo y en pequeño, es la parte útil. Contradice `DESIGN.md` §10,
  regla 6. «Heredar» tampoco dice qué se hereda.
- **Propuesta:** usar la descripción actual como título, traducir los grupos con los
  nombres del menú y mostrar primero lo que el rol tiene permitido.

![Permisos de un rol](./audits/images/usability/permissions.png)

<a id="p10"></a>

### 10. Una cosa, varios nombres

- **Pantalla:** Punto de ayuda, Perfil y cuenta, Cartera y Solicitudes. H22, H28,
  H61-H67. Esfuerzo **M**.
- **Qué confunde:**
  - Quien ayuda es «equipo de apoyo», «mentor» y «perfil de apoyo». El sitio es
    «Punto de ayuda» y «help desk».
  - La tarjeta «Acreditación» dice «Badge no disponible. Acredítate en el check-in».
  - «Solicitud» es pedir plaza, pedir ayuda y el formulario que crea la organización.
  - «RSVP» aparece como nombre de pestaña.
- **Propuesta:** una palabra por concepto en los tres idiomas, recogida en
  `DESIGN.md` §10: acreditación, mentor, punto de ayuda, asistencia. Reservar
  «solicitud» para la plaza y usar «petición» para la ayuda.

![Tarjeta de acreditación en la Cartera](./audits/images/usability/wallet-badge.png)

![Formulario para pedir ayuda](./audits/images/usability/help-request.png)

<a id="p11"></a>

### 11. Gestión de colas abre vacía

- **Pantalla:** `/queue`. H29, H35, H40. Esfuerzo **S**.
- **Qué confunde:** con todas las salas en pausa y equipos en cola, dice «Ningún equipo
  coincide con esta vista», como si hubiera un filtro puesto.
- **Propuesta:** decir la causa («3 salas en pausa, 4 equipos en cola») y enlazar a
  las salas. Reservar «ningún equipo coincide» para búsquedas y filtros.

<a id="p12"></a>

### 12. «Guardado» sin haber guardado nada

- **Pantalla:** formularios de solicitud, proyecto, evaluación, reto y perfil. H12,
  H20, H36. Esfuerzo **M**, por ser un patrón compartido.
- **Qué confunde:** «Guardado» aparece en un formulario vacío y sin tocar. Junto a
  «Guardar borrador», no queda claro si se guarda solo.
- **Prueba ciega:** «No sé si "Guardado" significa que hay algo guardado, porque aún
  no he puntuado nada.»
- **Propuesta:** `SaveStatus` no muestra nada hasta el primer cambio. Donde hay
  guardado automático, revisar si «Guardar borrador» sigue haciendo falta.

<a id="p13"></a>

### 13. Proyectos, una página sin salida

- **Pantalla:** `/gallery` sin plaza confirmada. H18. Esfuerzo **S**.
- **Qué confunde:** «La galería aún no está abierta» y nada más. No dice cuándo abre ni
  que para crear un proyecto hace falta tener plaza.
- **Propuesta:** indicar la fecha de apertura si existe. Si no la hay, quitar el
  destino del menú para quien todavía no tiene plaza.

![Proyectos para quien aún no tiene plaza](./audits/images/usability/applicant-projects.png)

<a id="p14"></a>

### 14. Un reto publicado parece averiado

- **Pantalla:** `/challenges/:id` como representante. H44. Esfuerzo **S**.
- **Qué confunde:** los textos y premios quedan en campos grises, pero las observaciones
  siguen editables y «Guardar cambios» está activo. El aviso, también en gris, no
  dice a quién pedir el cambio.
- **Propuesta:** mostrar lo publicado como texto, no como campos desactivados, y usar
  `Alert` con la forma de pedir el cambio. Activar «Guardar» solo si hay cambios.

![Reto publicado visto por la empresa](./audits/images/usability/sponsor-challenge-frozen.png)

<a id="p15"></a>

### 15. «Añadir externo»

- **Pantalla:** `/enterprises/:id?tab=members`. H46. Esfuerzo **S**.
- **Qué confunde:** nada dice que sea para añadir jueces.
- **Propuesta:** «Añadir juez» y etiqueta «Juez» en la fila.

![Miembros de una empresa](./audits/images/usability/sponsor-members.png)

<a id="p16"></a>

### 16. El panel de evaluación enseña las tripas

- **Pantalla:** `/challenges/:id?tab=judging`. H44. Esfuerzo **S**.
- **Qué confunde:** con la web en español, los criterios se leen «Innovation» y, debajo,
  la clave interna «innovation». No se ve la escala ni si el criterio es obligatorio.
- **Propuesta:** etiqueta en el idioma activo y, debajo, el tipo y la obligatoriedad,
  como ya hace el formulario de proyectos.

![Panel de evaluación de un reto](./audits/images/usability/sponsor-judging-panel.png)

<a id="p17"></a>

### 17. Instrucciones para otra persona

- **Pantalla:** `/logistics/activities`. H25, H26. Esfuerzo **S**.
- **Qué confunde:** al voluntariado le dice «Marca las actividades como registrables en
  la gestión del programa», página a la que no tiene acceso. Encima hay tres
  tarjetas de recuento vacías.
- **Propuesta:** con permiso, un enlace directo al programa; sin él, «Pide a la
  organización que active el registro». Sin actividad elegida, ocultar los recuentos.

![Actividades para el voluntariado](./audits/images/usability/volunteer-activities.png)

## 4. Prioridad baja

<a id="p18"></a>

### 18. «Registrar entrada» asigna la acreditación

`/logistics/presence`. H22, H24. **S**. La tarjeta «Asignar acreditación» termina en
«Registrar entrada» y, al lado, «Escaneo en puerta» es la entrada de verdad. Usar
«Asignar acreditación» en el botón.

![Asignación de acreditación](./audits/images/usability/accreditation.png)

<a id="p19"></a>

### 19. Fechas vacías sin significado

`/settings/event?tab=projects`. H17. **S**. «Apertura de la galería» en blanco no dice
si abre ya o nunca. Usar `nullOption` de `DateTimeInput`, como en las fechas de los
formularios de solicitud.

![Plazos de proyectos](./audits/images/usability/project-phases.png)

<a id="p20"></a>

### 20. La sala no sabe que ha terminado

`/judging`. H40. **S**. Con 2 de 2 equipos evaluados y la cola vacía, pone «Pide al
siguiente equipo que entre». Decir «Has evaluado a todos los equipos» y enlazar a los
resultados si la persona puede verlos.

![Cola terminada](./audits/images/usability/judge-queue-done.png)

<a id="p21"></a>

### 21. El menú tapa el selector de sala

`/judging` a 390 px. H36. **S**. El botón flotante del menú queda encima de la esquina
del selector. Reservar su hueco, como hace `PageHeader` en las demás páginas.

![Sala en el móvil](./audits/images/usability/judge-mobile.png)

<a id="p22"></a>

### 22. Invitar está escondido

`/users`. H10. **S**. Solo se llega a las invitaciones por el menú «…». Con permiso para
invitar, mostrar «Invitar usuario» como acción principal.

<a id="p23"></a>

### 23. La URL del logo, antes que el archivo

`/enterprises`, «Nueva empresa». H43, H44. **S**. Dos campos de URL van antes que los
botones de subir. La ficha de la empresa ya lo resuelve con vista previa, «Subir
logo» y «Usar una URL»: reutilizar ese control.

![Alta de empresa](./audits/images/usability/enterprise-new.png)

<a id="p24"></a>

### 24. Textos sueltos

H7. **S**.

- «Exportar datos de las applications»: «Exportar solicitudes».
- «Sin Solicitud» en Usuarios: «Sin solicitud».
- Punto de ayuda sin acceso repite «No tienes acceso a esto» como título y como texto
  en cuatro páginas. `AccessDenied` espera ahí a quién pedir acceso.

## 5. Decisiones pendientes

| Decisión | Recomendación | Afecta a |
|---|---|---|
| ¿Bloquear o confirmar una evaluación incompleta? | Confirmar: a veces un equipo no se presenta y hay que cerrar | 1 |
| ¿Notificar por defecto al crear un aviso? | Sí, y exigir al menos un destino | 2 |
| ¿Las salas deben seguir arrancando en pausa? | Sí, con el estado bien visible | 3, 11 |
| ¿Qué va primero en Inicio cuando hay varias cosas pendientes? | El orden de [4](#p4) | 4 |
| Nombres del grupo de evaluación | «Mi sala», «Colas», «Resultados» | 7 |
| ¿«Mentor» o «equipo de apoyo»? | «Mentor» si solo ayudan mentores; si no, «equipo de apoyo» en todas partes | 5, 10 |

## 6. Lo que ya funciona

- Pedir plaza: el progreso de cinco pasos y el mensaje tras enviar dicen qué pasará y
  desde qué dirección llegará el correo. Es el modelo para el resto.
- Programa marca «Ahora» y «Siguiente»: sirve tal cual para Inicio.
- Retirar la entrega de un proyecto avisa de la consecuencia antes de hacerlo.
- Control de TV enseña lo que se está emitiendo junto a los modos.
- Al seleccionar filas en la Bandeja de salida aparece «Enviar» con texto.

## 7. Método y límites

- App compilada de `staging` (`51e45827a`) con base de datos aislada, `seed` y
  `seed:mock`, más un evento en curso. Todas las personas y empresas son ficticias.
- Tareas completadas de principio a fin: pedir plaza, crear un proyecto, pedir ayuda,
  llamar y evaluar a un equipo, buscar a una persona para acreditarla, aceptar una
  solicitud y publicar un aviso. El resto de pantallas se revisaron sin completar su
  tarea. Recorrido en español a 1360 px y algunas pantallas a 390 px.
- Las pruebas ciegas las hicieron agentes con capturas fijas, no personas. Sirven para
  descartar problemas imaginados, no para medir cuánta gente tropieza. Sin cursor no
  ven los textos que aparecen al pasar por encima de un icono. Antes de rehacer Inicio
  conviene enseñárselo a dos o tres participantes reales.
- Fuera del alcance: los huecos y charlas de patrocinador (#1657), la logística de
  patrocinadores (#1662), el programa editable, la app móvil y las pantallas de TV.
