# Korte

Plataforma web de gestión y reservas para barberos independientes, orientada inicialmente a profesionales en República Dominicana.

## Objetivo del producto

Centralizar la gestión de servicios, precios, horarios, clientes y citas desde un panel web adaptable a computadoras, tablets y teléfonos móviles. En fases posteriores incorporará reservas mediante WhatsApp Business API para que los clientes puedan consultar disponibilidad, agendar, cancelar o reprogramar citas sin crear cuenta ni instalar aplicaciones.

## Tecnologías utilizadas

- **Frontend:** React + JavaScript
- **Entorno de desarrollo y compilación:** Vite
- **Enrutamiento:** React Router DOM
- **Estilos:** CSS
- **Cliente BaaS preparado (sin tablas ni autenticación en esta fase):** `@supabase/supabase-js`

## Requisitos

- Node.js (versión LTS compatible con Vite; verificado en v24.20.0)
- npm (verificado en 11.19.0)

## Instalación y ejecución local

1. Instalar dependencias:

```bash
npm install
```

2. Configurar variables de entorno locales (opcional en Fase 1 para levantar la interfaz, requerido cuando se conecte Supabase):

```bash
cp .env.example .env
```

Completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en tu archivo `.env` local (este archivo está excluido de Git).

3. Iniciar el servidor de desarrollo:

```bash
npm run dev
```

4. Compilar para producción:

```bash
npm run build
```

5. Ejecutar análisis estático (linter):

```bash
npm run lint
```

## Variables de entorno

Las variables se documentan en `.env.example`:

- `VITE_SUPABASE_URL`: URL del proyecto en Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave pública del proyecto (`anon` o `publishable key` de Supabase). Nunca debe utilizarse `service_role` en el frontend.

## Estructura inicial del proyecto

```text
korte/
├── public/
│   └── favicon.svg
├── src/
│   ├── constants/
│   │   └── routes.js
│   ├── layouts/
│   │   └── MainLayout.jsx
│   ├── lib/
│   │   └── supabase/
│   │       └── client.js
│   ├── pages/
│   │   └── Home.jsx
│   ├── styles/
│   │   └── global.css
│   ├── App.jsx
│   └── main.jsx
├── .env.example
├── .gitignore
├── .oxlintrc.json
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Estado actual (Fase 1)

Completado en esta fase:

- Inicialización base con Vite + React + JavaScript.
- Instalación de dependencias aprobadas (`react`, `react-dom`, `react-router-dom`, `@supabase/supabase-js`).
- Configuración inicial de enrutamiento con `MainLayout` y vista de verificación `Home`.
- Estilos globales base con reset y variables CSS neutras provisionales.
- Preparación controlada del cliente Supabase en `src/lib/supabase/client.js` sin conexión a tablas ni credenciales embebidas.
- Configuración de `.env.example` y `.gitignore`.

## Funcionalidades pendientes (fases posteriores)

- Sistema de diseño e identidad visual definitiva.
- Esquema de base de datos en PostgreSQL, relaciones y políticas RLS en Supabase.
- Autenticación de barberos con Supabase Auth.
- Gestión de servicios, precios, horarios, clientes y citas.
- Motor de disponibilidad y reservas.
- Integración con WhatsApp Business API.
- Suscripciones, pagos y panel administrativo.

## Contrato de integridad de citas para Supabase (A4.3)

- Cada cita debe tener un ID único, inmutable y no nulo. Toda consulta o mutación privada debe estar limitada a la barbería autorizada. Una actualización que no identifique una sola fila debe rechazarse.
- Usar una referencia nullable a la ficha de cliente dentro de la misma barbería. El teléfono no es único. Conservar por separado el destinatario, el contacto y los datos históricos del servicio. Desactivar o archivar fichas o servicios sin eliminar el historial ni reescribir las condiciones de la cita.
- Validar la fecha, la hora, la duración positiva dentro del día operativo y los estados `confirmed`, `completed` y `cancelled`. Usar una zona horaria explícita para la barbería. Guardar el precio histórico como importe no negativo con precisión de centavos. Mantener las transiciones de estado en el servidor.
- Resolver el servicio activo en el servidor y comparar sus condiciones con las aceptadas. Volver a validar la disponibilidad y guardar dentro de una sola transacción que impida solapamientos concurrentes, incluido el margen. Las citas confirmadas, completadas y retenidas ocupan su intervalo. Las canceladas lo liberan.
- Resolver una vinculación pendiente mediante una operación privada y auditable. Guardar la vinculación y la visita acreditada en una sola transacción. La acreditación debe ser idempotente por cita. Los endpoints públicos no deben exponer fichas, referencias internas ni detalles de los conflictos.
- Importar registros ambiguos o ilegibles conservando el original. Si el intervalo puede verificarse, conservarlo ocupado aunque falten otros datos. Si solo se conoce la fecha, proteger ese día. Si el alcance es indeterminado, impedir reservas hasta que pueda verificarse. Mantener aparte las correcciones explícitas y ocultar los totales de los períodos afectados.

El almacenamiento local actual conserva los registros dañados al guardar cambios independientes y permite descargar el documento original desde Citas. Una referencia a cliente puede corregirse eligiendo una ficha existente si la cita es identificable y sus demás datos son fiables. Los conflictos de identidad entre citas y los precios o fechas históricos faltantes requieren evidencia externa. `localStorage` no ofrece una transacción entre pestañas ni una agenda compartida entre dispositivos.

## Contrato temporal para Supabase (A4.4)

- La zona operativa es `America/Santo_Domingo`. En un futuro, guardar el identificador IANA en la barbería y usarlo en todas sus consultas y mutaciones. La zona del navegador y la zona de sesión de PostgreSQL quedan fuera de la interpretación de los turnos.
- Guardar la fecha del turno como `date` y la hora local como `time without time zone`. Horarios semanales, descansos y bloqueos se expresan en el calendario civil de la barbería. Conservar `date` y `startTime` tal como están en las citas históricas al migrar.
- En el servidor, resolver la fecha y la hora civil con la zona IANA de la barbería para obtener `starts_at` y `ends_at` absolutos (`timestamptz`). Conservar la zona aplicada a cada cita cuando se incorporen cambios de zona por barbería. Definir qué hacer con horas inexistentes o duplicadas antes de habilitar zonas con horario de verano.
- Usar un único instante del reloj del servidor por operación. Comprobar `starts_at >= ahora + anticipación` al reservar y `ahora >= starts_at` al completar. Validar solapamientos y guardar dentro de una misma transacción. `created_at` y los demás eventos de auditoría son instantes absolutos y se intercambian en ISO 8601 con `Z` u offset explícito.
- Para estadísticas por fecha de servicio, derivar «hoy» en la zona de la barbería. «Últimos 7 días» abarca hoy y los seis días civiles anteriores. «Este mes» abarca el mes civil en curso. La reserva pública, el comprobante y el mensaje de WhatsApp indican la hora de Santo Domingo.

El modo local usa la hora absoluta del dispositivo. La zona configurada en ese dispositivo no cambia la agenda, pero un reloj incorrecto puede afectar las comprobaciones hasta que el servidor sea la autoridad temporal.

## Contrato de perfil público y slugs para Supabase (A6.1)

- **Separación de datos públicos y privados:** Las consultas públicas deben usar una vista o RPC de solo lectura (`public_business_profiles`) que exponga únicamente los campos autorizados para clientes (`slug`, `name`, `description`, `logo_url`, `photos`, `address`, `public_phone`, `time_zone`, `is_emergency_paused`, `public_pause_message`, servicios activos/válidos con precio y duración, y horarios semanales sin notas internas). La nota interna de pausa (`emergency_note`) **no debe exponerse** al público; mientras no exista un campo público autorizado (`public_pause_message`), mostrar siempre el mensaje genérico. Nunca exponer fichas de clientes, citas, teléfonos privados, notas, estadísticas ni etiquetas internas de pausas o bloqueos.
- **Validación y unicidad de slugs:** El identificador público (`slug`) acepta solo letras minúsculas ASCII, dígitos y guiones simples (3 a 60 caracteres), excluyendo slugs reservados de la aplicación. En PostgreSQL, garantizar unicidad global normalizada con un índice único (p. ej. `CREATE UNIQUE INDEX businesses_slug_unique_idx ON businesses (lower(slug)) WHERE slug IS NOT NULL AND slug <> '';`).
- **Conservación del enlace publicado:** Editar el nombre comercial nunca debe modificar automáticamente el `slug` publicado. Si en el futuro se permite cambiar un `slug` publicado, considerar una tabla `business_slug_history` para redirigir enlaces antiguos compartidos por WhatsApp.
- **Rutas compatibles:** `/reservar/:slug` resuelve un perfil específico sin generar negocios ficticios cuando el enlace no existe o es inválido. `/reservar` permanece compatible durante la transición local.
- **Almacenamiento de imágenes:** No guardar archivos binarios ni URLs `data:`/`blob:` en `localStorage` ni en filas de base de datos. En Supabase Storage se prevé el bucket `shop-media` con tipos MIME `image/jpeg`, `image/png` y `image/webp`, límite de 2 MB y rutas `businesses/{businessId}/{logo|gallery}/{ext}`. El contrato está centralizado en `src/utils/shopProfile.js` y `src/lib/supabase/publicBusinessContract.js`.

El modo local actual guarda el perfil y las reservas en `localStorage` a modo de demostración: no ofrece aislamiento real entre negocios, autenticación, sincronización entre dispositivos ni validación transaccional del servidor.

## Contrato de reservas familiares y preparación para pagos (A6.2)

- **Modelo de datos en cliente (local):**
  - Cada destinatario genera una cita independiente con su propio `id`, `clientName`, `clientId: null`, `clientPhone` y `contactName` compartidos, snapshot histórico del servicio (`serviceId`, `serviceName`, `serviceDescription`, `price`, `durationMinutes`), `bufferMinutes`, `date`, `startTime`, `source: 'whatsapp_link'`, `status: 'confirmed'` y `createdAt`.
  - Cuando la reserva incluye de 2 a 5 personas, todas las citas comparten `bookingGroupId` (UUID estable), su posición `bookingGroupIndex` (`1..N`) y `bookingGroupSize` (`2..5`). Las reservas individuales (`1` persona) conservan el formato previo sin campos de grupo.
  - El primer turno se alinea a los minutos `:00` y `:30` de la hora local de la barbería. Cada integrante posterior empieza al terminar el servicio anterior. Toda la secuencia cabe en un tramo continuo de la misma fecha. Las duraciones familiares se expresan en minutos completos para guardar horas exactas.
- **Contrato transaccional e idempotencia para Supabase:**
  - Crear un RPC atómico (p. ej. `create_public_booking_group`) que reciba `business_slug`, `date`, `start_time`, `contact_phone`, `contact_name`, `notes`, `members[]` (1 a 5 ítems con nombre y snapshot aceptado del servicio) e `idempotency_key` (UUID único por intento de reserva).
  - Dentro de **una sola transacción** con bloqueo por barbería y fecha:
    1. Resolver la barbería por su slug y garantizar la unicidad de `(business_id, idempotency_key)`. Un reintento con los mismos datos devuelve la confirmación original con el mismo ID de grupo e IDs de cita. Si la llave se reutiliza con datos distintos, rechazar la solicitud.
    2. Validar que cada servicio siga activo y coincida con el precio/duración aceptados.
    3. Recalcular toda la secuencia en la zona operativa de la barbería usando un único instante `now()` del servidor. Validar la jornada, la cuadrícula de inicio, la anticipación, las pausas, los descansos, los bloqueos y las citas existentes con sus márgenes históricos antes de insertar.
    4. Insertar el registro de cabecera del grupo y todas las citas (1 a 5) o hacer `ROLLBACK` completo si cualquiera falla.
  - En modo local (`localStorage`), el grupo se construye completo y se escribe mediante una sola operación `setItem`, pero **no resuelve concurrencia entre pestañas ni entre dispositivos**.
- **Preparación para pagos:**
  - Prever una tabla `booking_groups` (`id`, `business_id`, `idempotency_key`, `group_size`, `total_amount_cents`, `currency`, `created_at`) referenciada por `appointments.booking_group_id`.
  - `total_amount_cents` equivale exactamente a la suma en centavos de los importes históricos (`price`) de las citas individuales del grupo, permitiendo en A6.3 distribuir un único pago completo entre las citas independientes sin recalcular precios si el catálogo cambia.
  - En A6.2 no se implementan cuentas bancarias, comprobantes, vencimientos ni estados de pago.

## Cuadrícula, duración y márgenes históricos (A6.2.1)

- La agenda y la reserva pública ofrecen inicios en `:00` y `:30` de la hora local, dentro de la jornada. Si la barbería abre a las 09:15, el primer inicio posible es a las 09:30. Las citas nuevas, administrativas o públicas, ocupan la duración exacta del servicio y guardan `bufferMinutes: 0`. Desaparecen los ajustes de intervalo, margen individual y margen familiar de Horarios. Se mantienen la anticipación, la pausa, los descansos y los bloqueos.
- Las reservas familiares nuevas guardan una cita por integrante con su horario original. Los integrantes son consecutivos. El campo `bookingGroupBufferMode` conserva el valor compatible `after-group` con margen cero. Los valores históricos `after-group` y `between-members` siguen interpretándose según el margen guardado.
- Las citas existentes mantienen su hora, duración y márgenes registrados. Al evaluar una nueva cita, se respeta el margen efectivo registrado a ambos lados de cada cita ocupada. Cancelar libera únicamente la cita cancelada y su margen. Conservar la ubicación original de un integrante fuera de la cuadrícula requiere una secuencia histórica verificable. Una reprogramación a un inicio distinto usa la cuadrícula fija y conserva el margen registrado, la referencia familiar y los datos originales.
- Serializar altas, cancelaciones, reprogramaciones y cambios de disponibilidad que afecten la fecha. Si un movimiento abarca dos fechas, bloquear ambas en un orden estable. Puede usarse una restricción de exclusión para impedir solapamientos de intervalos de servicio confirmados y completados. La validación de los márgenes y sus excepciones requiere comprobar los intervalos y la pertenencia al bloque dentro de la transacción antes de confirmar los cambios.

## Configuración administrativa de pagos (A6.3.1, política vigente en A6.3.4)

- **Política**. `paymentSettings.policy` guarda `mode` (`in-person` u `optional-transfer` para nuevas reservas), junto con los campos históricos `proofLeadMinutes` y `lastMinuteWindowMinutes`. En negocios nuevos y datos sin configuración se usa efectivo presencial. `required-transfer` se conserva para interpretar reservas previas y su vencimiento. Una configuración heredada en ese modo ofrece efectivo a clientes nuevos hasta que el barbero guarde explícitamente una de las modalidades vigentes.
- **Cuentas**. `paymentSettings.bankAccounts[]` guarda `id`, `bankName`, `holderName`, `accountType`, `accountNumber` como texto, `currency: 'DOP'` e `isActive`. El ID generado se conserva en las ediciones. El banco es de texto libre. Los espacios y guiones del número se eliminan al guardar y los ceros iniciales se conservan. Para detectar duplicados se compara el nombre de banco sin distinción de mayúsculas ni acentos, junto con el número. La validación comprueba el formato del formulario, sin verificar la existencia de la cuenta, su titularidad, longitudes por banco ni dígitos de control. El esquema admite únicamente datos de destino de transferencia.
- **Integridad**. Una modalidad de transferencia exige al menos una cuenta activa y válida. Si desactivar o eliminar una cuenta rompe esa condición, pedir al barbero que active otra cuenta o guarde explícitamente Pago presencial. Una cuenta referenciada se conserva y puede desactivarse cuando la política lo permita. En la demostración, la consulta de referencias reconoce la colección futura `payments[]` con `bankAccountId` (nulo para pagos sin cuenta). Si hay historial y no se puede verificar esa referencia, se bloquea la eliminación. Los cambios de pagos se guardan sin reescribir las reservas existentes.

### Contrato para el backend

- Guardar la política y las cuentas por `business_id` con acceso administrativo limitado a la barbería autorizada. Establecer ID inmutable, unicidad por barbería del banco normalizado y número, moneda `DOP` y referencia de pago a cuenta de la misma barbería con borrado restringido. Serializar cambios de política, activación y borrado para comprobar en la misma transacción que el negocio conserva una cuenta activa cuando exige o permite transferencias.
- El perfil público por slug queda limitado a su lista actual de campos. El futuro contrato de instrucciones requiere acceso a una reserva, un método seleccionado de transferencia y una barbería coincidente. Resolver en el servidor una cuenta activa, válida y autorizada para esa operación. Responder con los datos de destino necesarios (`bankName`, `holderName`, `accountType`, `accountNumber`, `currency`) y las condiciones aplicables a esa reserva. Excluir el listado administrativo de cuentas, su estado, los pagos ajenos y las referencias internas.
- Al crear una futura reserva con pago, guardar una copia inmutable de la política aceptada (`mode`, anticipación y plazo corto) junto con la reserva o la cabecera familiar. Cuando se emitan instrucciones de transferencia, conservar en el futuro pago el ID de cuenta y una copia de los datos de destino publicados para esa operación. Guardar por separado los importes en centavos y la moneda, incluidos los importes asignados a cada cita familiar. Leer esas copias para el historial. Aplicar la configuración vigente a nuevas operaciones y conservar los términos de las reservas ya creadas.

### Reglas aprobadas para las fases siguientes

- El pago anticipado obligatorio será configurable. Las reservas de última hora requerirán pago inmediato con un plazo corto. El vencimiento nunca podrá quedar después del inicio del servicio.
- Un comprobante presentado a tiempo quedará pendiente de revisión. El cliente podrá corregir un comprobante rechazado antes del vencimiento. Después del vencimiento, el barbero decidirá manualmente. La falta de comprobante permite cancelar la reserva según la política. Un comprobante a tiempo pendiente de revisión debe distinguirse de la falta de comprobante.
- Inicialmente se aceptarán pagos completos. Una reserva familiar tendrá un pago por el total, distribuido entre sus citas según sus importes históricos. Si se cancela una cita familiar, su devolución se determinará a partir del importe asignado a esa cita. La barbería recibe las transferencias y gestiona las devoluciones.
- **Pendiente de definir**. La reemisión si se desactiva una cuenta ya comunicada, los límites de intentos y el criterio de revisión de comprobantes, y los plazos y condiciones concretas de cancelación y devolución.

La persistencia local es una demostración en `localStorage`. La configuración bancaria y la copia local de respaldo son datos administrativos.

## Reservas públicas, anticipos y comprobantes simulados (A6.3.2)

- **Modalidades**. Pago presencial en efectivo guarda la cita con el flujo habitual y sin un registro financiero inicial. En modalidad opcional el cliente elige efectivo o transferencia. La cita queda confirmada en la agenda de inmediato y la transferencia opcional tiene su propio estado financiero. Las citas históricas `held` por transferencia obligatoria conservan sus intervalos y márgenes hasta resolverse según A6.3.3.
- **Vencimiento**. Convertir la fecha civil y la hora de la primera cita en un instante en `America/Santo_Domingo`. Sea `normal = inicio - anticipación` y `corto = plazo corto configurado`. Si `normal - ahora >= corto`, guardar el vencimiento normal. Si no, usar `ahora + corto` cuando `inicio - ahora >= corto`. Con menos tiempo, dirigir al cliente al barbero. Los límites exactos son inclusivos. Un plazo corto se calcula con el instante de guardado, y su vista previa indica que es estimado. Guardar el vencimiento como instante ISO y conservar la política aceptada.
- **Datos locales**. Cada cita nueva guarda la política aceptada. Las transferencias añaden `paymentId` y un solo registro en `payments[]` por cita individual o grupo. El pago vincula `appointmentId` o `bookingGroupId`, `bankAccountId`, una copia de la cuenta y de la política, `totalCents`, `currency: 'DOP'`, `allocations: [{ appointmentId, amountCents }]`, vencimiento, estado y metadatos de presentación. El total se deriva de los precios históricos en centavos y debe ser positivo para transferir. Cada distribución suma exactamente el total. El comprobante simulado solo contiene `kind: 'demo'` y `submittedAt`. La presentación se puede realizar desde el resumen de la sesión local que creó el pago. El resumen sigue mostrando las instrucciones aceptadas si el barbero edita la cuenta después.

### Contrato transaccional y de acceso

- **Reservas y pagos**. Limitar todas las filas a la barbería autorizada. Un pago inicial de anticipo tiene exactamente un destino, cita individual o cabecera familiar. Añadir unicidad por destino, referencias a citas y cuenta de la misma barbería y unicidad por cita dentro de la distribución. Guardar el total y los importes individuales como enteros en centavos, con moneda DOP, y validar la suma dentro de la transacción. Un grupo, sus citas, su pago y su distribución se insertan o se rechazan juntos.
- **Retención e idempotencia**. Resolver hora e importe con un único instante del reloj del servidor. Comparar catálogo, secuencia, política y cuenta con lo que aceptó el cliente, y volver a validar la disponibilidad y los márgenes históricos según A6.2.1. Serializar por barbería y fecha la creación de turnos y las transiciones que liberen intervalos. Aplicar la protección contra solapamientos a `held`, `confirmed` y `completed`. Garantizar unicidad por barbería y llave de idempotencia. Un reintento del mismo contenido recupera el resultado previo y usar la llave con datos distintos se rechaza. Mantener restricciones de unicidad también sobre el pago y la presentación para que un reintento no duplique registros.
- **Privacidad**. La vista general por slug excluye cuentas, pagos y comprobantes. El backend futuro debe autorizar las opciones e instrucciones del checkout para la barbería y la operación concreta, verificar el método de transferencia y resolver solo cuentas activas y válidas. Conservar la copia emitida como parte del pago y limitar su lectura al cliente autorizado para esa reserva o al personal autorizado de la misma barbería. El ID mostrado al cliente identifica la reserva, pero por sí solo no autoriza consultas ni presentación de comprobantes.
- **Almacenamiento**. Guardar comprobantes reales en un bucket privado de Supabase Storage. El backend asigna la ruta del objeto ligada a barbería, reserva y pago, valida acceso, tipo y tamaño, y entrega acceso acotado solo al cliente autorizado y al personal autorizado. Validar la presentación y conservar sus eventos en el backend. El flujo local no genera archivos, URLs de acceso ni cargas.
- **Estados financieros**. La presentación a tiempo cambia `pending-payment` a `pending-verification`. Conserva la retención y no reconoce ingresos. Una repetición de la misma presentación es idempotente. Las demás transiciones y sus efectos en la agenda quedan definidos en A6.3.3.

El modo local guarda citas y pago en una sola escritura y comprueba si el documento cambió antes de guardar. El navegador no ofrece una transacción compartida entre pestañas o dispositivos ni autorización de servidor. Korte no custodia ni transfiere fondos.

## Verificación manual, vencimientos y devoluciones (A6.3.3)

### Estados, decisiones y auditoría

| Transición | Requisito | Efecto |
|---|---|---|
| `pending-payment` → `pending-verification` | Primer comprobante a tiempo | Conserva la retención. Registra la fecha de presentación. |
| `pending-verification` → `verified` | El barbero confirma explícitamente que comprobó en su cuenta la recepción del importe completo e indica el importe exacto | Registra importe, fecha y carácter simulado. Confirma solo las citas que seguían retenidas. Un grupo se verifica una vez por el total original. |
| `pending-verification` → `proof-rejected` | Rechazo con motivo sobre el intento vigente | Archiva el intento con presentación, fecha de rechazo y motivo privado. Conserva la retención. |
| `proof-rejected` → `pending-verification` | Nuevo comprobante antes del vencimiento aplicable, con reserva apta para corrección | Conserva los intentos anteriores y mantiene retenidas las citas afectadas. |
| `proof-rejected` después del plazo | Decisión explícita de conservar o cancelar, con motivo | Conserva el estado financiero rechazado. Confirma o cancela las citas que seguían retenidas y registra la decisión y su fecha. |
| `pending-payment` → `expired` | Transferencia obligatoria que llegó al vencimiento sin haber presentado comprobante | Cancela únicamente citas retenidas por ese pago, registra el motivo y libera sus intervalos al completar la escritura. |

- Una presentación a tiempo pendiente de revisión puede verificarse después del vencimiento. Las citas completadas y previamente canceladas se conservan tal como estaban. Pago presencial y transferencia opcional quedan fuera del vencimiento automático. La reprogramación de una cita obligatoria pendiente debe dejar su inicio en el vencimiento histórico o después, además de superar la validación normal de disponibilidad.
- Cancelar un integrante conserva intactos el importe original, su distribución y las demás citas. Si ya hay un comprobante por revisar, verificar el pago familiar exige confirmar el total original y conciliar explícitamente las citas canceladas. La presentación pública se detiene si cambió la composición de la reserva. La reemisión queda pendiente cuando se cancela un integrante, cambia la cuenta ya comunicada o el cliente transfirió un importe distinto al original.
- Las devoluciones viven en `refunds[]` y referencian `paymentId` y `appointmentId`. Solo proceden para una cita cancelada con pago verificado atribuible. El saldo en centavos descuenta devoluciones pendientes y registradas. Una devolución pendiente reserva saldo y puede registrarse como realizada tras confirmación explícita. También se puede registrar una devolución ya realizada manualmente o decidir que el saldo restante queda sin devolución, con motivo. Las devoluciones parciales separadas usan llaves distintas. Repetir la misma llave con el mismo contenido conserva el mismo registro. Una cita legada sin pago verificable no genera una devolución ni un cobro financiero.
- Los resúmenes públicos muestran el estado y permiten corregir un comprobante durante la sesión autorizada de la demostración. Los motivos de rechazo o decisión y el historial privado quedan en el panel administrativo. Los reportes operativos y financieros se describen en A6.3.4.

### Contrato para Supabase

- **Aislamiento y autorización.** Vincular pagos, citas, comprobantes, auditorías y devoluciones a `business_id`. Autorizar revisión y devolución solo a personal habilitado de la barbería. Autorizar al cliente a presentar o corregir únicamente para su propia reserva y en su ventana vigente. Mantener el objeto y el historial de cada intento en almacenamiento privado, y excluir los motivos administrativos de todas las proyecciones públicas.
- **Carreras y escrituras.** En una transacción, bloquear la fila del pago, el intento vigente y las citas afectadas. Releer el estado con el reloj del servidor. Una revisión debe identificar el intento exacto. En el instante del vencimiento, una primera presentación que se serializa antes de la reconciliación puede conservar la retención. Una vez persistido el vencimiento no se admiten presentaciones tardías. Para estados pendientes de revisión, el proceso de vencimiento no altera el pago ni cancela las citas. Registrar expiración, cancelaciones y liberación juntas. Aplicar idempotencia por barbería y operación y conservar el actor, el instante, los valores y el resultado de cada evento.
- **Automatización.** Ejecutar un proceso del backend que detecte pagos obligatorios sin comprobante al alcanzar el vencimiento histórico. Reprocesar sin duplicar transiciones y reintentar fallos. El modo local revisa al cargar, al recuperar el foco y mediante el reloj de una pestaña abierta. Una escritura fallida deja las retenciones vigentes. El backend deberá ejecutarse aunque ningún navegador esté abierto.
- **Devoluciones.** Asegurar referencias a pago verificado y cita cancelada de la misma barbería y fijar la moneda y la asignación histórica. Serializar por cita las solicitudes, los saldos pendientes y las confirmaciones. Verificar que la suma de importes pendientes y realizados no supere la asignación. Garantizar unicidad de la llave de solicitud y evitar más de una devolución pendiente por cita. Registrar monto, motivo, actor, fechas y confirmación de la operación manual. Korte registra las decisiones del barbero, quien ejecuta las transferencias fuera de Korte.
- **Integridad.** Conservar filas ambiguas o corruptas para revisión y operar solo con relaciones, asignaciones e historiales verificables. La demostración no ofrece autorización real de servidor, transacciones entre pestañas ni reconstrucción de recibos públicos después de cerrar la sesión.

## Cobros, fecha efectiva y políticas vigentes (A6.3.4)

- **Reservas nuevas.** Ofrecer efectivo presencial o efectivo con transferencia opcional. Confirmar todas las citas válidas de la reserva al guardar, independientemente del método o comprobante. La transferencia puede llegar antes o al llegar a la barbería y el barbero verifica su recepción antes de iniciar el servicio. La falta de transferencia en una nueva reserva confirmada no genera un vencimiento. Los plazos, retenciones y decisiones de las reservas obligatorias históricas siguen rigiéndose por sus snapshots.
- **Cobros.** Reutilizar un pago por cita individual o grupo. El cobro exige confirmación del dinero recibido y el importe histórico completo. En una transferencia se conserva la cuenta emitida, o se registra la cuenta activa comprobada para un cobro administrativo sin instrucciones previas. El comprobante sigue siendo un evento separado del cobro. El pago conserva `verification.receivedAt` como instante efectivo declarado, `verifiedAt` como instante de registro y `verification.method` como medio recibido. Una verificación de transferencia a partir del inicio agendado exige motivo de excepción. Registrar el hecho y ambas fechas reales, sin retroceder el instante de verificación.
- **Cambio a efectivo.** Para un anticipo opcional pendiente sin comprobante en revisión, el barbero confirma explícitamente que no hay transferencia en curso ni dinero recibido sin conciliar. Registrar `cash-selected` y `cashSwitch` en el mismo pago. El cobro posterior en efectivo agrega su propio método de verificación. La cuenta, los importes aceptados y los intentos anteriores quedan archivados. Un pago verificado o un comprobante pendiente de revisión requiere el flujo de conciliación correspondiente.
- **Operación y familia.** Completar una cita es una transición de servicio, incluida la finalización excepcional sin cobro registrado. Cobrar y completar una cita se puede hacer en una sola operación con su acreditación de visita. El cobro familiar registra el total una sola vez y guarda una asignación histórica por integrante. La finalización combinada aplica solo a la cita elegida. Las cancelaciones, reprogramaciones y devoluciones individuales mantienen sus reglas. Si la composición cambió, cobrar el total original exige conciliar explícitamente las citas canceladas. La reemisión de instrucciones para un importe distinto queda pendiente.
- **Reportes.** El valor de servicios completados y los completados sin cobro registrado se atribuyen a la fecha del servicio. Los cobros brutos se atribuyen a `receivedAt` y las devoluciones realizadas a `refundedAt`, en la zona `America/Santo_Domingo`. Los pendientes de verificación y devolución son saldos actuales. La proyección incluye el valor de citas confirmadas de inicio futuro. Un pago verificado sin fecha efectiva y una devolución histórica sin fecha efectiva se muestran aparte de los totales de período. Las citas antiguas sin pago verificable solo aportan su valor de servicio. Cobros netos = cobros brutos − devoluciones realizadas. El indicador mide movimientos de dinero.

### Contrato para Supabase

- Validar a nivel transaccional la configuración comercial vigente para altas nuevas y mantener el modo obligatorio únicamente en el historial. Conservar política, cuenta, total y asignaciones por cita al emitir una instrucción. Durante un cambio a efectivo, bloquear el pago y su intento vigente, verificar que no está conciliado ni pendiente de revisión y guardar la decisión del actor autorizado.
- Separar las transiciones de cita, comprobante, pago y devolución. Validar el importe exacto en centavos, el destino y la totalidad del grupo. Garantizar unicidad por cita individual o grupo y la referencia de cada integrante a un único pago. Registrar el cobro, la finalización seleccionada y la acreditación de visita en una transacción idempotente. Un reintento o completar otra cita del grupo no genera otro cobro.
- Usar `timestamptz` para las fechas efectivas y para los eventos de auditoría. El reloj del servidor asigna `verifiedAt` y `recordedAt`. La fecha efectiva es un dato confirmado explícitamente por el operador y debe ser válida y no posterior al registro. Conservar el actor, la evidencia y el motivo de excepción. Agrupar los movimientos por fecha civil de la barbería y separar los históricos sin fecha efectiva. Verificar los límites de devoluciones y preservar `refundedAt` junto al instante de registro.
- Aplicar autorización por barbería y guardar comprobantes en almacenamiento privado. Resolver los vencimientos históricos en el backend y serializarlos con la presentación y revisión. La demostración local no valida dinero en un banco, no sincroniza entre dispositivos y no reemplaza esas garantías.

## Autogestión pública de reservas (A6.4)

- El comprobante de una reserva pública nueva ofrece abrir o copiar su enlace de gestión. El enlace usa un identificador aleatorio opaco en el fragmento de la URL. La demostración guarda el enlace y su ámbito junto con las citas en una sola escritura de `localStorage`. Solo funciona con los datos del mismo navegador. La demostración no ofrece autenticación, autorización segura, caducidad ni revocación de credenciales en un servidor. Las reservas que se emitieron antes de A6.4 conservan su historial y requieren atención del barbero.
- En Horarios, el barbero configura por separado la anticipación mínima para cancelar y reprogramar. Se muestran ambas condiciones antes de confirmar y se guarda la política aceptada. Cero permite actuar hasta antes del inicio. Con un límite positivo, el instante exacto del corte todavía permite actuar. La reprogramación aplica el plazo aceptado al turno actual y la anticipación, pausa, jornada, descansos, bloqueos y disponibilidad vigentes al turno de destino. Los nuevos inicios son a `:00` o `:30` en `America/Santo_Domingo`.
- Cada acción afecta a una sola cita, incluso dentro de una familia. Las cancelaciones requieren confirmación, preservan el historial y liberan el horario tras guardar. Las citas iniciadas, completadas y canceladas quedan fuera de autogestión. La reprogramación conserva identidad, servicio, precio, duración, márgenes y vínculos. Una selección desactualizada o una escritura fallida deja el horario y estado anteriores.
- El enlace muestra únicamente la barbería, sus citas autorizadas, los nombres de sus integrantes, el servicio, precio, hora, estado y las condiciones aplicables. Los pagos verificados permanecen registrados. Si corresponde una devolución, el barbero la gestiona manualmente dentro de la asignación histórica de esa cita y del saldo disponible. Las operaciones que requieren conciliación se derivan al barbero. La página no reemite instrucciones bancarias ni cambia importes, pagos, devoluciones o asignaciones.

### Contrato de autogestión para Supabase

1. **Emisión y almacenamiento.** Emitir en el servidor un token de portador opaco de alta entropía con el generador criptográfico del entorno. Entregarlo una vez con el comprobante por HTTPS. Guardar solo su huella verificable en una tabla privada, con `business_id` inmutable, reserva, conjunto exacto de citas, permisos, política aceptada, fecha de emisión, caducidad y revocación. Guardar la clave del verificador solo en el servidor si se usa un verificador con clave. Excluir tokens y verificadores de logs, analítica, proyecciones y copias accesibles al público. Recibir el token en una petición protegida fuera de la URL del servidor y aplicar límites de intentos. [Prácticas de OWASP para tokens en enlaces](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html#url-tokens)
2. **Validación, caducidad y revocación.** Verificar el token, su vigencia y su revocación con el reloj del servidor en cada consulta y mutación. Definir una caducidad finita antes de habilitar la función en producción. Revocar el enlace anterior al reemplazarlo por pérdida o exposición. Rechazar tokens vencidos, revocados o fuera de ámbito con una respuesta pública genérica. Resolver el negocio y la membresía desde el permiso guardado. Teléfono, nombre e ID de cita no son credenciales. Reservar el acceso directo a las tablas a roles autorizados, aplicar RLS por barbería y exponer una respuesta pública con campos permitidos mediante un punto de entrada de servidor. [Políticas RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
3. **Transacción y concurrencia.** Validar el permiso, la versión de la cita, la confirmación, el estado financiero, el plazo aceptado y la disponibilidad en una transacción. Usar un único instante de servidor. Bloquear la cita y serializar cambios de disponibilidad en el negocio y las fechas afectadas, con orden estable entre fechas. Releer el destino antes de actualizar y aplicar la protección de solapamientos del contrato de citas. Registrar la operación y el resultado con una llave de idempotencia ligada al permiso, cita y acción. Un reintento idéntico recupera el resultado anterior. Una llave reutilizada con datos distintos se rechaza. Un fallo revierte también la liberación del horario y la auditoría.
4. **Historial y pagos.** Registrar actor, hora y cambios antes y después sin guardar el token en la auditoría. Preservar el ID de cita y de grupo, la política aceptada, las condiciones históricas del servicio y los vínculos financieros. Mantener toda devolución en el flujo administrativo, con el límite histórico individual y los importes ya comprometidos o realizados. Resolver pagos inciertos antes de permitir la operación afectada. La demostración local comprueba consistencia y escrituras fallidas. El servidor debe ofrecer la autorización definitiva, aislamiento entre barberías, reloj confiable y protección contra carreras.

## Añadir a mi calendario (A6.5.1)

- El comprobante y la gestión pública permiten descargar `korte-reserva.ics` con las citas activas de la reserva según el estado guardado al descargarlo. Cada integrante activo de una reserva familiar genera un evento con su horario real. Las citas retenidas aparecen como tentativas y las canceladas o completadas quedan fuera.
- Cada evento incluye la barbería, el servicio, inicio y fin calculados con la duración del servicio y la ubicación pública cuando existe. Korte convierte la hora civil de `America/Santo_Domingo` a instantes UTC en el archivo. El identificador de calendario permanece estable al reprogramar una cita y no copia el identificador interno, el enlace de gestión, datos de clientes ni información de pago.
- La descarga se genera localmente. Las cancelaciones y reprogramaciones no actualizan automáticamente el calendario personal. Revisa o elimina el evento anterior cuando cambie la reserva.

## Compartir el enlace de reservas (A6.5.2)

- En **Configuración → Enlace de reservas**, el barbero puede ver, copiar y abrir el enlace público. Korte usa el origen desde el que se abrió la aplicación y el slug guardado en `/reservar/:slug`. Si el slug falta o es inválido, usa la ruta compatible `/reservar`. El enlace contiene únicamente la dirección pública y no lleva datos privados ni tokens de gestión.
- El barbero puede editar el saludo de reservas para compartirlo o copiarlo. Korte añade el enlace público al final. El saludo admite hasta 240 caracteres y se conserva mientras el panel permanezca abierto. WhatsApp abre el mensaje preparado para seleccionar un destinatario y enviarlo manualmente. Si el portapapeles falla o no está disponible, Korte ofrece el texto completo para copiarlo manualmente.
- Un enlace de `localhost` o de loopback funciona en el dispositivo que ejecuta Korte. Una IP de red local requiere conectividad con esa red. En la demostración, `localStorage` conserva el perfil y la agenda por navegador y origen, por lo que un enlace accesible desde otro dispositivo no comparte esos datos. El uso con clientes requiere un despliegue accesible y persistencia compartida.
- El código QR se genera localmente con `qrcode` y codifica exactamente el enlace público visible. La vista previa y la descarga `korte-reservas.svg` usan la misma imagen. El QR comparte las limitaciones de acceso del enlace que codifica.

## Inicio, Estadísticas y Configuración (A7)

- Inicio muestra la agenda del día civil de Santo Domingo con sus estados. Las próximas citas confirmadas empiezan después del instante actual. Desde A8.4.1.1, la disponibilidad de hoy agrupa los servicios activos por duración y consulta el motor para cada duración. Un día sin horarios disponibles puede preceder a otros días reservables.
- **Proyección del día en Inicio (A8.4.1.1).** Suma en centavos los precios históricos de las citas completadas y confirmadas de hoy, incluso si ya llegó su hora. Cada integrante de una reserva familiar aporta su propio precio una sola vez. Cobros, anticipos y devoluciones se calculan por separado. Si el historial del día o la suma no son verificables, se indica «Sin verificar». Queda pendiente revisar la diferencia con la proyección de Estadísticas, que sigue contando solo confirmadas de inicio futuro de cualquier fecha.
- Estadísticas aplica el filtro a las fechas de servicio y a las fechas efectivas de cobro y devolución según el indicador. La proyección de confirmadas futuras y los saldos pendientes de transferencia y devolución reflejan el estado actual. Si el historial de devoluciones no se puede verificar, sus totales y el cobro neto se muestran como «Sin verificar». Inicio y Estadísticas comparten los cálculos financieros.
- Configuración muestra las reglas de cancelación y reprogramación vigentes para nuevas reservas y enlaza al editor existente en Horarios. Si el perfil, la modalidad de pago o los datos de una cuenta en edición cambian desde otra pestaña, Korte conserva el borrador, avisa y protege los valores guardados.
