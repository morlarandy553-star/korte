---
name: korte-development
description: Desarrolla cambios autorizados en Korte con React, JavaScript y Vite. Úsala al tocar reservas, disponibilidad, historial, pagos o contratos de persistencia.
---

# Desarrollo de Korte

## Implementación

- Sigue el flujo real desde la ruta y sus componentes hasta las utilidades, el contexto y la persistencia. Reutiliza componentes, hooks y utilidades antes de incorporar otros. Mantén React y CSS en la interfaz, las reglas compartidas en funciones de dominio y las lecturas y escrituras en la capa de persistencia.
- Conserva los contratos de citas, tiempo operativo, perfil público, grupos y pagos del [README](../../../README.md). Preserva identificadores, referencias y snapshots históricos, incluidos precios, duraciones, márgenes entre citas, política de pago y asignaciones que correspondan. Usa el catálogo vigente para altas y conserva los registros incompletos o ambiguos para revisión sin deducir valores históricos.

## Disponibilidad y reservas

- Usa la misma disponibilidad en la agenda y la reserva pública. Alinea cada inicio de reserva a los minutos `:00` y `:30` de la hora local de la barbería. Si abre a las 09:15, el primer inicio posible es a las 09:30. Ocupa la duración real del servicio y guarda `bufferMinutes: 0`. Revalida jornada, descansos, bloqueos, pausa, anticipación, solapamientos y márgenes registrados de citas existentes. La configuración de reservas conserva la anticipación y la pausa.
- Admite reservas de una a cinco personas. Solo el primer integrante se alinea a la cuadrícula. Cada integrante posterior empieza al finalizar el servicio anterior. Valida el tramo completo y persiste una cita por persona en una sola operación. Conserva los horarios y márgenes históricos de las citas existentes, incluida la política familiar registrada.
- En el contrato de Supabase, valida y guarda dentro de una transacción que serialice operaciones concurrentes sobre el mismo ámbito de disponibilidad. Usa una llave de idempotencia por barbería e intento. Un reintento equivalente recupera el resultado original y una reutilización con datos diferentes se rechaza. Verifica estos límites según el modo de persistencia. El almacenamiento local carece de agenda compartida entre dispositivos y de transacciones entre pestañas.

## Pagos y decisiones pendientes

- Confirma la reserva nueva válida de inmediato al guardarla. Ofrece pago presencial en efectivo o transferencia opcional. Si se elige transferencia, debe realizarse y el barbero debe verificar su recepción antes de iniciar el servicio. La falta de una transferencia opcional no vence la reserva.
- La transferencia anticipada obligatoria fue descartada para nuevas reservas según A6.3.4. Conserva las condiciones, plazos y retenciones de las reservas obligatorias históricas conforme a sus snapshots y al contrato aplicable.
- Mantén independientes los estados de cita, comprobante, cobro y devolución. Un comprobante presentado requiere verificación para registrar dinero recibido. Reutiliza un pago por cita individual o grupo y conserva la asignación histórica por integrante. Valida unicidad, importe e historial antes de registrar cobros o devoluciones. Guarda conjuntamente los cambios que deban surtir efecto juntos y hazlos idempotentes para evitar duplicaciones por reintentos o concurrencia.
- Deja pendientes las penalizaciones, depósitos y retenciones económicas por inasistencia. Solicita autorización antes de resolver cualquier política de negocio pendiente.
