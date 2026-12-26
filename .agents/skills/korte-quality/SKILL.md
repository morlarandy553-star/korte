---
name: korte-quality
description: Revisa cambios de Korte y valida regresiones mediante pruebas automatizadas autorizadas. Úsala para verificar reservas, operaciones financieras, persistencia, seguridad y rendimiento.
---

# Calidad de Korte

## Revisión y pruebas automatizadas

- Revisa el diff, sus puntos de entrada y los contratos afectados. Usa Vitest para probar reglas de dominio y casos límite con datos sintéticos. En integración, recorre los flujos pertinentes desde la interfaz o el contexto hasta la persistencia de prueba y comprueba el resultado guardado.
- Según el cambio, prueba límites de horario, márgenes, solapamientos, reservas familiares y reintentos. Verifica por separado estados de cita, comprobante, cobro y devolución, así como importes, asignaciones y fechas efectivas. Simula escrituras fallidas y confirma que conservan el estado previo o el resultado definido por el contrato, sin éxitos falsos ni cambios parciales.
- Comprueba que las proyecciones públicas excluyan datos privados, que el frontend no incluya credenciales privilegiadas y que los contratos futuros limiten lecturas y escrituras a la barbería autorizada. Usa fixtures de negocios diferentes cuando el cambio lo requiera. Distingue en el informe qué verifica el modo local y qué requiere comprobar autorización, concurrencia o aislamiento en un backend autorizado.
- Examina regresiones de rendimiento y mantenimiento en el flujo afectado, incluidas escrituras, lecturas o renderizados repetidos y duplicación de reglas. Verifica la compilación cuando esté autorizada.
- Conserva las pruebas que detectan regresiones. Cambia expectativas solo cuando puedas justificar el cambio con una regla de negocio autorizada.

## Verificación en Windows

Ejecuta los comandos que correspondan al alcance autorizado. Revisa el estado de Git antes y después para identificar cambios propios y preexistentes.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
git diff --check
git status --short
```

Entrega un informe breve con los archivos modificados, el resultado de cada comprobación ejecutada, errores, limitaciones y un checklist específico para las verificaciones manuales o visuales del propietario. Deja esas comprobaciones a su cargo y señala cuáles siguen pendientes.
