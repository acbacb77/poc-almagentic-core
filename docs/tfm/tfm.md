# Resumen

Los agentes de IA actuales planifican, escriben código, ejecutan herramientas y abren *pull requests*. Con ellos, el ingeniero deja de ejecutar cada fase del ciclo de vida del software y pasa a definir la intención y a supervisar y validar el trabajo de los agentes. Se gana velocidad, pero aparecen riesgos nuevos. Un agente con permisos de escritura que lee texto no confiable (issues, comentarios, páginas web) puede ser manipulado mediante *prompt injection*, heredar las credenciales de una persona o modificar los controles que deberían vigilarlo.

Este Trabajo Fin de Máster diseña y construye una prueba de concepto (POC) de ALM agéntico: un ciclo de vida de aplicaciones completo, desde que entra una petición hasta que se retira una versión de la API, en el que agentes basados en modelos de lenguaje (Claude) hacen el trabajo y las personas conservan las decisiones importantes. La solución tiene cuatro piezas. Hay tres repositorios con responsabilidades separadas (aplicación, plataforma y GitOps) y dos identidades no humanas de mínimo privilegio (GitHub Apps con tokens de una hora). El agente de código trabaja dentro de un *harness* de siete capas de defensa. Y el triage sigue un patrón que separa pensar de actuar: el modelo propone sin herramientas ni permisos, y un script determinista valida la propuesta y la aplica. El mismo patrón se usa en los PRs, donde un segundo agente revisa cada cambio contra la especificación y un colaborador puede pedir correcciones al agente de código con un comentario `@claude`. Por último, la aprobación de una petición y el merge de su especificación lanzan al agente sin que nadie le escriba un prompt; en la prueba, una feature completa pasó de petición a cierre en 25 minutos. La imagen resultante sale probada, firmada y con su procedencia y su SBOM verificables, y los commits del agente salen firmados por GitHub. El despliegue a staging se hace por GitOps: un bot propone, un check verifica la firma y el origen, y una persona aprueba con un merge.

La POC termina con una demo grabada de dos casos de uso: una funcionalidad nueva pedida por una persona, que llegó a staging en unos 18 minutos con cuatro decisiones humanas, y un parche de seguridad que propuso Dependabot.

El documento recoge el problema, el estado del arte, las decisiones de diseño con sus alternativas, la implementación y las iteraciones con los modelos, y termina con unas conclusiones sobre el proceso: cómo la IA hizo de copiloto en cada parte del trabajo y qué cambia en el desarrollo de software. Por el camino hay un intento de *prompt injection* que el sistema detecta y neutraliza.

**Palabras clave:** agentes de IA, SDLC agéntico, ALM, Claude Code, *spec-driven development*, *prompt injection*, GitOps, seguridad de la cadena de suministro, *human-in-the-loop*.

# Introducción

## Contexto

Entre 2023 y 2026 los asistentes de programación pasaron de autocompletar líneas a resolver tareas completas de forma autónoma. Un estudio reciente sobre IA agéntica en el ciclo de vida del software documenta que el porcentaje de tareas resueltas en el *benchmark* SWE-bench Verified pasó del 1,96 % en octubre de 2023 al 78,4 % en abril de 2026, y que los estudios controlados miden ahorros de tiempo de entre el 13,6 % y el 55,8 % [1]. Los analistas del sector describen 2026 como el año en que los agentes dejaron de ser asistentes dentro de una herramienta y empezaron a colaborar en todo el ciclo: análisis, diseño, construcción, pruebas y entrega [2].

Cuando un agente puede ejecutar comandos, instalar dependencias, abrir *pull requests* o desplegar, pasa a ser un actor del proceso, con identidad, permisos y capacidad de causar daño. Además de comprobar que el código generado es correcto, hay que decidir cómo se gobierna un sistema en el que parte del trabajo lo hacen entidades no humanas.

## Motivación

Las organizaciones que adoptan agentes de código suelen hacerlo de forma oportunista: un desarrollador instala un asistente, le da acceso a su repositorio y a sus credenciales, y empieza a delegarle tareas. Ese patrón tiene tres problemas:

- El agente actúa con los privilegios del humano. Si el desarrollador puede saltarse la protección de la rama principal, el agente también puede.
- El agente lee contenido no confiable. Un issue o un comentario de un tercero puede contener instrucciones dirigidas al modelo, y en 2026 se publicaron ataques reales de este tipo contra los flujos de CI/CD de los principales proveedores de agentes [3][4].
- El proceso no deja rastro. Si el agente no tiene identidad propia, no se distingue qué hizo una persona y qué hizo un modelo, y eso complica la auditoría y el cumplimiento normativo.

Este trabajo quiere demostrar, con una implementación real y reproducible, que se puede aprovechar la productividad de los agentes manteniendo el control humano y la seguridad a lo largo de todo el ciclo de vida, desde la entrada de la demanda hasta la retirada.

## Objetivos

El objetivo general es diseñar, construir y validar una POC de ciclo de vida de aplicaciones (ALM) en la que agentes de IA hagan el trabajo de cada fase bajo un modelo de gobierno que asegure el control humano, el mínimo privilegio y la trazabilidad.

Los objetivos específicos son:

1. Analizar cómo cambia el SDLC con la capa agéntica y qué modelos y estándares emergentes existen.
2. Diseñar una arquitectura que separe lo que el agente puede modificar de los controles que lo gobiernan.
3. Implementar un *harness* de defensa en profundidad para el agente de código y comprobar que bloquea las acciones prohibidas.
4. Implementar la entrada de demanda con un agente de triage resistente a *prompt injection*.
5. Cubrir el resto del ciclo: especificación, implementación, CI, seguridad, cadena de suministro, despliegue GitOps, operación, mantenimiento y retirada.
6. Documentar el proceso, las iteraciones con los modelos y los resultados de forma que la POC sea reproducible.

## Alcance y limitaciones

- La POC usa como sistema de ejemplo una API REST sencilla (catálogo de productos en Python/FastAPI). La aplicación es simple a propósito, porque lo que se estudia es el proceso.
- Todo funciona con herramientas gratuitas o de bajo coste: repositorios públicos de GitHub, GitHub Actions, Docker Desktop y una suscripción de Claude.
- El entorno de *staging* es un cluster Kubernetes local; no se cubre un despliegue en nube pública.
- La POC la opera una sola persona, por lo que algunos controles pensados para equipos (aprobación por una segunda persona) se sustituyen por un *bypass* de administrador auditado.

## Metodología

El trabajo avanza tarea a tarea, y en cada una intervienen dos papeles:

| Papel | Quién | Qué hace |
|---|---|---|
| Autor | Persona que realiza el TFM | Plantea la tarea, revisa y aprueba cada cambio, y hace la configuración que la sesión del asistente no puede hacer (protección de ramas, etiquetas de versión, secretos) |
| Asistente | Claude, como ingeniero de plataforma | Investiga en la documentación oficial y en la web, implementa en una rama, abre el PR e incorpora las correcciones |

Todas las tareas siguen el mismo ciclo:

![Figura 1. Ciclo de trabajo de cada tarea: el asistente implementa en un PR y el autor lo aprueba o pide cambios.](figuras/ciclo.png)

| Aspecto | Cómo se organiza |
|---|---|
| Plan | 18 tareas: 12 principales y 6 extensiones (A a F), detalladas en el capítulo 4 |
| Seguimiento | Bitácora versionada y panel de avance en `poc-almagentic-core`; esta memoria se regenera al cerrar cada tarea |
| Registro | El capítulo 6 recoge todas las iteraciones con el asistente |

## Estructura del documento

Cada capítulo responde a uno de los requisitos de la entrega:

| Capítulo | Contenido | Requisito de la entrega |
|---|---|---|
| 1. Introducción | Contexto, motivación, objetivos, alcance y metodología | Claridad en el problema |
| 2. Definición del problema | Cambio del SDLC, riesgos de la capa agéntica y reto concreto | Claridad en el problema |
| 3. Estado del arte | Modelos de ciclo de vida, herramientas y seguridad en CI/CD | Claridad en el problema |
| 4. Diseño de la solución | Requisitos, decisiones, arquitectura, identidades, gobierno y plan | Proceso de diseño y desarrollo |
| 5. Desarrollo e implementación | Lo construido en cada tarea | Proceso de diseño y desarrollo |
| 6. Iteraciones con los modelos | Papeles de los modelos y registro de las iteraciones relevantes | Iteraciones con modelos |
| 7. Documentación técnica reproducible | Requisitos previos, estructura de los repositorios y solución de problemas | Documentación técnica reproducible |
| 8. Conclusiones | La IA como copiloto del proyecto y su impacto en el desarrollo de software | Cierre |
| Anexo A | Glosario | Documentación técnica reproducible |

# Definición del problema

## Del SDLC tradicional al SDLC agéntico

El ciclo de vida del desarrollo de software (SDLC) organiza el trabajo en fases (requisitos, diseño, construcción, pruebas, despliegue, mantenimiento) que ejecutan personas. La gestión del ciclo de vida de aplicaciones (ALM) es más amplia: abarca la aplicación desde la idea hasta su retirada e incluye la gestión de la demanda, el gobierno y la operación. El SDLC es una parte del ALM [5].

En el SDLC agéntico, los agentes ejecutan el trabajo de cada fase y las personas definen la intención y juzgan el resultado [6]. Las fases se mantienen, pero cambian la unidad de trabajo, el cuello de botella y los riesgos:

| Aspecto | SDLC tradicional | SDLC agéntico |
|---|---|---|
| Quién ejecuta cada fase | Personas | Agentes, supervisados por personas |
| Unidad de trabajo | *Sprint* de semanas | Tarea que un agente resuelve en minutos u horas |
| Cuello de botella | Escribir código | Especificar bien y revisar |
| Artefacto central | El código | La especificación, de la que se deriva el código |
| Riesgo dominante | Errores humanos | Agentes con demasiados privilegios o manipulados |
| Trazabilidad | Quién hizo el commit | Quién pidió, qué agente actuó, quién aprobó |

## Riesgos específicos de la capa agéntica

El proyecto OWASP publicó en diciembre de 2025 su *Top 10 for Agentic Applications* [7], un catálogo de los riesgos propios de los sistemas que planifican, usan herramientas y actúan con autoridad delegada. Para este trabajo los más relevantes son estos:

| Código | Riesgo | En qué consiste |
|---|---|---|
| ASI01 | Secuestro del objetivo del agente (*goal hijack*) | Instrucciones ocultas en los datos que procesa el agente |
| ASI02 | Mal uso de herramientas | El agente usa una herramienta legítima con fines no previstos |
| ASI03 | Abuso de identidad y privilegios | El agente actúa con toda la autoridad del usuario aunque la tarea solo requiera una parte |
| ASI04 | Vulnerabilidades en la cadena de suministro agéntica | Servidores MCP, *plugins* o *skills* comprometidos |
| ASI06 | Envenenamiento de memoria y contexto | Manipulación de la memoria o el contexto que el agente reutiliza |

En 2026 se documentaron ataques de inyección contra flujos de CI/CD que usan agentes de código. En esos ataques bastaba un único issue sin autenticar para ejecutar código remoto con las configuraciones por defecto publicadas por los propios proveedores [3][4].

## El reto concreto

El trabajo responde a esta pregunta:

> ¿Cómo se construye un ciclo de vida de aplicaciones completo en el que agentes de IA hagan el trabajo de cada fase, conservando el control humano de las decisiones, aplicando mínimo privilegio a los agentes y resistiendo la manipulación a través del contenido que procesan?

De la pregunta salen cuatro requisitos que guían el diseño:

1. El agente no puede modificar los controles que lo vigilan (separación de funciones).
2. Cada agente tiene su propia identidad, credenciales de vida corta y solo los permisos que necesita (mínimo privilegio).
3. El contenido externo se trata como datos y nunca como instrucciones, de modo que el sistema sigue siendo seguro aunque el modelo sea engañado.
4. Cada cambio relevante requiere una aprobación humana y queda registrado (humano en el bucle y trazabilidad).

# Estado del arte

## Modelos de ciclo de vida para la era agéntica

Todavía no hay un estándar formal y universal, aunque varios enfoques apuntan en la misma dirección:

- AI-DLC es una metodología que AWS propuso en 2025. Organiza el trabajo en tres fases (*Inception*, *Construction* y *Operations*) que se ejecutan en ciclos cortos llamados *bolts*, con aprobación humana obligatoria en cada etapa [8][9]. Está muy ligada al ecosistema de AWS (Kiro, Amazon Q Developer).
- En el *Spec-Driven Development* (SDD) la especificación pasa a ser el artefacto principal y el código se deriva de ella. Se ha convertido en práctica de facto: GitHub Spec Kit es una CLI de código abierto compatible con más de 30 agentes [10][11]. Según [10], las especificaciones refinadas por humanos reducen hasta en un 50 % los errores de generación de código.
- Cisco Outshift propone el modelo *spec → harness → loop*, en el que las personas son dueñas de la especificación y del *harness* (contexto, permisos, guardarraíles) y los agentes ejecutan ciclos continuos de entrega [12].
- AGENTS.md es un formato común para dar contexto a los agentes de código y lo gobierna la Linux Foundation [11].

## SDLC agéntico, ALM agéntico y ADLC

Los tres términos se usan a menudo como sinónimos, aunque designan cosas distintas:

| Término | Qué designa | Relación con este trabajo |
|---|---|---|
| AI-driven SDLC / AI-DLC | Ciclo de desarrollo dirigido por IA con validación humana en cada etapa; AI-DLC es la metodología concreta de AWS [8][9] | La POC aplica sus principios en las fases del SDLC |
| SDLC agéntico | Los agentes hacen el trabajo de cada fase del desarrollo [6] | Núcleo de la POC |
| ALM agéntico | El mismo enfoque extendido a todo el ciclo de vida, incluidas demanda, operación y retirada | Alcance completo de la POC (tareas A a E) |
| ADLC (*Agent Development Lifecycle*) | Ciclo de vida para construir agentes como producto, con *evals* además de tests unitarios [13][14] | Fuera de alcance; se usa en la tarea C para evaluar el harness |

Dicho de forma breve, en el SDLC agéntico los agentes construyen software y en el ADLC el software que se construye son agentes.

La POC lleva estos principios a una implementación real y los amplía en dos direcciones. Cubre las fases del ALM que AI-DLC no trata (demanda, *releases*, mantenimiento y retirada) y añade una capa de gobierno que la metodología describe poco: identidades propias para los agentes, un harness que los contiene y trazabilidad por versión. La figura 2 sitúa cada tarea del plan en una de las tres zonas.

![Figura 2. Qué parte de la POC corresponde al SDLC que cubre AI-DLC y qué parte la amplía hasta el ALM agéntico.](figuras/alcance.png)

## Herramientas de agentes de código

| Herramienta | Modelo de coste | Puntos fuertes | Limitaciones para la POC |
|---|---|---|---|
| Claude Code | Suscripción Claude (Pro o superior) o API | CLI, permisos y *hooks* configurables, *sandbox*, salida estructurada, uso en CI | No es gratuita |
| Gemini CLI | Gratuita con cuenta personal (1.000 peticiones/día) | Código abierto, buen límite gratuito | En la versión gratuita los datos pueden usarse para mejorar productos |
| GitHub Copilot (agente) | Suscripción | Integración nativa con GitHub | Menos control sobre el *harness* |
| Kiro (AWS) | Suscripción | SDD nativo | Ligado al ecosistema AWS |
| Microsoft 365 Copilot | Licencia de M365 | Productividad ofimática | No es un agente de código |

## Cambios en las herramientas de *build*, *scan* y *deploy*

Las herramientas base se mantienen y se les añade una capa nueva:

| Área | Qué cambia |
|---|---|
| Build y CI | GitHub presentó en junio de 2026 flujos de trabajo agénticos definidos en lenguaje natural que se compilan a YAML de Actions, y GitLab ofrece desde enero de 2026 agentes de planificación y revisión [15] |
| Escaneo | Además del código hay que analizar lo que consume el agente: servidores MCP, *skills* y configuración. OWASP publicó un Top 10 específico para *skills* de agentes [7] |
| Cadena de suministro | CycloneDX 1.7 es el estándar práctico para los inventarios de componentes de IA (AI-BOM), y empieza a firmarse la procedencia de los propios agentes con Sigstore y SLSA [16][17] |
| Despliegue | El agente es una identidad más y sus credenciales en CI deben ser de vida corta y específicas por entorno [4] |

## Seguridad de agentes en CI/CD

Los incidentes de 2026 siguen el mismo patrón: contenido no confiable (un issue, un comentario, una descripción de PR) llega a un agente que tiene acceso a los secretos del *pipeline* y permisos de escritura [3][4]. Las recomendaciones publicadas coinciden en cuatro medidas:

- Separar el razonamiento del modelo de la ejecución de acciones privilegiadas.
- Restringir quién puede disparar un agente (solo usuarios con permiso de escritura).
- Dar al agente credenciales mínimas y de vida corta.
- No exponer secretos al proceso que lee el contenido no confiable.

El diseño del capítulo 4 parte de estas cuatro medidas.

# Diseño de la solución

## Requisitos

### Requisitos funcionales

- RF1. Un usuario puede pedir un cambio mediante un formulario estructurado.
- RF2. Un agente clasifica la petición (tipo, prioridad, tamaño, criterios de aceptación) y un humano decide.
- RF3. Un agente genera la especificación a partir de la petición aprobada.
- RF4. Un agente implementa la especificación con tests y abre un PR firmado con su identidad.
- RF5. Cada PR pasa por CI, análisis de seguridad y revisión por un agente.
- RF6. Cada versión genera SBOM, firma y procedencia, y se despliega en *staging* mediante GitOps tras aprobación humana.
- RF7. Una alerta en operación se convierte en un issue que el agente puede resolver.
- RF8. Una versión de la API se puede deprecar y retirar de forma controlada.
- RF9. Cada versión dispone de un informe de trazabilidad de extremo a extremo.

### Requisitos no funcionales

- RNF1. Seguridad: el agente no puede modificar sus propios controles ni actuar con privilegios humanos.
- RNF2. Resistencia a inyección: el contenido externo nunca se trata como instrucciones.
- RNF3. Coste: herramientas gratuitas salvo la suscripción del modelo.
- RNF4. Reproducibilidad: la POC se puede montar desde cero con la guía del capítulo 7.
- RNF5. Trazabilidad: toda acción queda asociada a una identidad humana o de agente.

## Decisiones de diseño

| Decisión | Elección | Alternativas consideradas | Motivo |
|---|---|---|---|
| Plataforma de código y CI | GitHub + Actions | GitLab CI, Azure DevOps | Spec Kit, atestaciones y entornos integrados; gratuito en repos públicos |
| Visibilidad de repos | Públicos | Privados | En GitHub Free, la aprobación de despliegues y las atestaciones en privado requieren planes de pago |
| Agente de código | Claude Code | Gemini CLI (gratuito), Copilot, Kiro | Control fino de permisos, *hooks*, *sandbox* y salida estructurada |
| Aplicación de ejemplo | API REST en Python/FastAPI | TypeScript/Node, Java/Spring | Pequeña, rápida de construir y fácil de enseñar |
| Número de repositorios | 3 (app, core, gitops) | 1 repo; 2 repos | Separación de funciones: el agente no toca el *pipeline* ni la infraestructura. Coste estimado: +30 % de trabajo |
| Staging | Kubernetes de Docker Desktop + Argo CD | Cluster efímero en CI; nube pública | Persistente, sin coste; permite operación real (alertas) |
| Modelo de despliegue | GitOps *pull* | *Push* desde CI | GitHub nunca necesita acceso de red al portátil |
| Identidad del agente | GitHub App | Segunda cuenta de usuario | Tokens de 1 hora, permisos por repositorio, patrón empresarial |
| Aprobación humana del despliegue | Merge aprobado en gitops | Entornos protegidos de Actions | Funciona igual en repos públicos y deja rastro en git |
| Ejecución del agente de código | Devcontainer interactivo y, con la extensión F, GitHub Actions disparado por la etiqueta `aprobado` y el merge de la spec | Solo devcontainer; solo Actions | El devcontainer permite trabajar en pareja con el agente y enseñar el harness; Actions quita los prompts manuales sin añadir ni quitar aprobaciones humanas |

## Arquitectura

La solución se reparte en tres repositorios con responsabilidades y permisos distintos:

| Repositorio | Contenido | Quién escribe |
|---|---|---|
| `poc-almagentic-app` | Código de la API, especificaciones y *harness* del agente | El agente, mediante PRs revisados |
| `poc-almagentic-core` | Workflows reutilizables, estándares de agentes, documentación | Solo humanos |
| `poc-almagentic-gitops` | Estado deseado del cluster (Argo CD) | Un bot abre PRs; un humano aprueba |

La figura 3 sigue un cambio desde que el agente abre el PR hasta que Argo CD lo despliega en *staging*. El responsable aprueba en dos puntos: el merge del código en app y el merge de la promoción en gitops.

![Figura 3. Flujo de un cambio por los tres repositorios, desde el PR del agente hasta la sincronización de Argo CD.](figuras/flujo-cambio.png)

Los controles viven en un repositorio al que el agente no tiene acceso. Los workflows de CI, seguridad y triage están en core y la aplicación los llama por versión (`@v1`), de modo que el agente puede proponer cambios en app pero no puede alterar las comprobaciones que se ejecutan sobre ellos.

## Identidades y mínimo privilegio

| Identidad | Tipo | Alcance | Permisos | Uso |
|---|---|---|---|---|
| `almagentic-agent` | GitHub App | Solo app | Contenido, PRs e issues (lectura y escritura). Sin permiso sobre workflows | Agente de código en el devcontainer |
| `almagentic-promoter-gitops` | GitHub App | Solo gitops | Contenido y PRs | Abrir PRs de promoción |
| `github-actions[bot]` | Token del workflow | El repo que lo ejecuta | Definidos por job | Triage, CI |
| Responsable humano | Usuario | Los 3 repos | Administrador con *bypass* auditado | Aprobar y fusionar |

La App del agente no tiene el permiso *Workflows*, así que GitHub rechaza cualquier *push* suyo que modifique `.github/workflows/`, aunque una inyección se lo pida.

## Modelo de gobierno

- La rama principal está protegida en los tres repositorios: PR obligatorio, sin *force push* ni borrado, y aprobación de *Code Owners* en app y gitops.
- Hay aprobaciones humanas en tres puntos: la decisión sobre la petición (etiqueta `aprobado`), el merge del código y el merge de la promoción.
- Los cambios del propio responsable se fusionan con un *bypass* auditado, porque en una POC de una sola persona nadie más puede aprobarlos. Cada uso queda registrado en *Rules → Insights*.

## Plan de trabajo

El plan original de 12 tareas cubría el SDLC. Al analizar el alcance del ALM se añadieron cinco extensiones (A a E) para cubrir demanda, *releases*, mantenimiento, retirada y trazabilidad. Más tarde se añadió la F, que lanza al agente de código desde GitHub Actions para que el desarrollador no tenga que escribirle un prompt en cada feature:

| # | Tarea | Tipo | Fase ALM |
|---|---|---|---|
| 1 | Definir alcance y stack | Principal | Gobierno |
| 2 | Crear repos y entorno aislado | Principal | Gobierno |
| 3 | Harness del agente | Principal | Construcción |
| ↳ A | Entrada de demanda con agente de triage | Extensión ALM | Demanda |
| 4 | Spec de la feature con Spec Kit | Principal | Demanda |
| 5 | Implementación por el agente + tests | Principal | Construcción |
| 6 | CI: build, tests y lint | Principal | Calidad |
| 7 | Scan de seguridad | Principal | Calidad |
| 8 | Agente revisor y respuesta a `@claude` | Principal | Calidad |
| ↳ F | Agente autónomo en Actions | Extensión | Construcción |
| 9 | Supply chain: SBOM, firma y procedencia | Principal | Entrega |
| 10 | Deploy GitOps con gate humano | Principal | Entrega |
| ↳ B | Gestión de releases | Extensión ALM | Entrega |
| 11 | Cerrar el loop de operación | Principal | Operación |
| ↳ C | Mantenimiento continuo | Extensión ALM | Operación |
| ↳ D | Retirada de un endpoint v1 | Extensión ALM | Retirada |
| ↳ E | Informe de trazabilidad | Extensión ALM | Gobierno |
| 12 | Guion y ensayo de la demo | Principal | Gobierno |

# Desarrollo e implementación

Cada apartado sigue el mismo esquema: qué se construyó, la decisión que más pesó, el problema principal y el resultado comprobado. Los detalles de cada paso están en la bitácora del repositorio core.

## Tareas 1 y 2: alcance, repositorios e identidades

Se crearon los tres repositorios con su estructura base (README, devcontainer, CODEOWNERS y el *bootstrap* de Argo CD), un *ruleset* en la rama principal de cada uno y dos GitHub Apps con permisos mínimos, cada una instalada en un único repositorio.

Un hallazgo temprano condicionó el diseño: GitHub no permite aprobar un PR propio. Si el agente trabajara con la cuenta del humano, sus PRs saldrían a nombre de este y nadie podría aprobarlos. La identidad propia del agente es, por tanto, lo que hace posible la aprobación humana, además de una buena práctica de seguridad.

## Tarea 3: el harness del agente

El *harness* es el conjunto de controles que rodean al agente de código. Tiene siete capas, desde las que solo orientan al agente hasta las que impone la plataforma. Las capas 1 a 5 se definen una vez en core (`agent-standards/`) y cada repositorio de aplicación las copia y declara la versión que usa.

![Figura 4. Capas del harness en el camino de una acción del agente. Las capas 3 a 5 actúan en Claude Code y las capas 6 y 7 en GitHub.](figuras/harness.png)

| Capa | Dónde | Qué impone | ¿La impone GitHub? |
|---|---|---|---|
| 1. Contexto | `AGENTS.md`, `CLAUDE.md` | Cómo trabajar; el contenido externo son datos | No |
| 2. Constitución | `.specify/memory/constitution.md` | Principios no negociables para cada spec | No |
| 3. Permisos | `.claude/settings.json` | Permitido, pregunta o prohibido | No |
| 4. Hook | `.claude/hooks/guard.py` | Bloqueo por análisis de cada subcomando | No |
| 5. Sandbox | `.claude/settings.json` | Red limitada; sin lectura de secretos | No |
| 6. Identidad | GitHub App | Token de 1 h, un repo, sin Workflows | Sí |
| 7. Plataforma | CODEOWNERS + ruleset | PR obligatorio y aprobación humana | Sí |

Las capas 6 y 7 siguen funcionando aunque el agente consiga saltarse las anteriores, que es lo que pide la defensa en profundidad.

La pieza que más trabajo llevó fue el hook. Las reglas de permisos de Claude Code comparan el texto del comando, así que `git push origin main` se bloquea pero `git push origin HEAD:main` no. `guard.py` analiza cada subcomando de una línea compuesta y bloquea las escrituras sobre ficheros protegidos (también con `sed -i` o redirecciones), el *push* a la rama principal por cualquier *refspec*, el *force push*, los cambios en la configuración de git, la lectura de claves y los comandos `gh` peligrosos. Tiene 45 casos de prueba.

Al revisar el arranque apareció un riesgo que no estaba en el diseño: VS Code reenvía al contenedor el *helper* de credenciales de git y el agente SSH del humano, con los que el agente podría haber hecho *push* como administrador. `start-agent.sh` los anula antes de arrancar Claude Code con el token de la App.

## Extensión A: entrada de demanda con agente de triage

Las peticiones llegan como issues con una plantilla (qué se necesita, para quién, qué valor aporta, criterios y urgencia). Un agente de triage propone tipo, prioridad, tamaño, criterios de aceptación, preguntas abiertas, duplicados y riesgos, y un responsable decide con la etiqueta `aprobado`.

Una petición es texto de un usuario, así que es la vía de entrada de la inyección de prompts. La decisión de diseño fue separar pensar de actuar:

![Figura 5. Flujo del triage: el modelo propone sin herramientas y un script determinista valida y aplica.](figuras/triage.png)

| Job | Quién | Permisos | Qué hace |
|---|---|---|---|
| `analyze` | Claude, sin herramientas | Leer issues | Lee la petición y devuelve un JSON según un esquema cerrado |
| `apply` | Script determinista | Escribir issues | Valida el JSON, neutraliza menciones y HTML y aplica etiquetas y comentario |

El texto de la petición nunca pasa por la shell ni por expresiones del workflow, el modelo solo se lanza para colaboradores, el script solo acepta valores de listas cerradas y nunca añade `aprobado`, y cualquier fallo marca la petición para triage manual. La validación tiene 12 pruebas.

## Tarea 4: especificación con Spec Kit

Spec Kit 1.1.0 se añadió a app con sus *skills* y plantillas versionadas, de modo que el agente no instala nada. Las plantillas pasan a formar parte del harness, protegidas por permisos y CODEOWNERS. `AGENTS.md` fija el flujo en dos PRs: primero la spec y, cuando está fusionada, el plan, las tareas y el código.

El problema principal fue que el agente no pudo ejecutar ningún comando. Bubblewrap, que aísla cada comando, necesita crear *user namespaces*, y el perfil seccomp por defecto de Docker lo impide. Como el harness exige el sandbox, el agente se quedó sin shell. No buscó otra vía: explicó el error, citó la regla que le impide rodear un bloqueo y propuso dos salidas. Se eligió arrancar el contenedor con `seccomp=unconfined`, que mantiene el sandbox por comando; desactivar el sandbox se descartó porque eliminaba una capa.

Con el sandbox operativo, el agente abrió el PR #9 con la spec del catálogo de productos (issue #5): tres historias de usuario, 12 requisitos y 5 criterios de éxito. Lo que el issue no fijaba aparece como supuesto explícito, no como requisito inventado. Fue la primera vez que el flujo se cumplió entero: el autor era `almagentic-agent[bot]` y el responsable lo aprobó con su cuenta, sin *bypass*.

## Tarea 5: implementación por el agente

El agente encadenó `/speckit-plan`, `/speckit-tasks` y `/speckit-implement` y abrió el PR #10 con el plan, el esqueleto de la aplicación, la validación del catálogo, los dos endpoints y la observabilidad. El PR enlaza cada criterio de aceptación con sus tests (55) y justifica cada dependencia con su alternativa y su licencia.

La spec dejaba decisiones abiertas. El agente las tomó, las razonó en `research.md` y las listó en el PR: el precio como texto (`"4.95"`) para conservar los dos decimales, el identificador como *slug* opaco y `/metrics` público, que más tarde pasaría a un puerto aparte. El responsable las aceptó.

También dejó anotado lo que no pudo hacer: arrancar la API a mano (no tiene `curl`), cambiar una dependencia (lo bloquearon los permisos) y pasar el lint sobre `guard.py`, que no puede modificar. La revisión cubrió esos huecos y el merge cerró la petición. El catálogo recorrió así todo el camino con tres aprobaciones humanas: la petición, la spec y el código.

## Tarea 6: CI como check obligatorio

La tarea lleva tests, lint y tipos a una máquina limpia de GitHub Actions. `reusable-ci.yml` vive en core e instala exactamente lo que fija `uv.lock`; app lo llama con `@v1` y el ruleset exige `ci / checks` además de la aprobación de Code Owners. El workflow usa acciones fijadas por SHA, permisos de solo lectura y entradas por variables de entorno, y el agente no puede cambiarlo porque vive en otro repositorio.

La prueba del bloqueo fue un PR (app#12) con un `import` sin usar. El CI terminó en rojo con la anotación de ruff en la línea exacta y GitHub bloqueó el merge.

## Tarea 7: escaneo de seguridad

Un segundo check obligatorio, también en core, busca problemas de seguridad y de gobierno:

| Escaneo | Herramienta | Qué bloquea |
|---|---|---|
| `sast` | bandit | Problemas de severidad media o alta; ignora los `# nosec` |
| `dependencies` | pip-audit y pip-licenses | Vulnerabilidades en `uv.lock` y licencias fuera de la lista permitida |
| `secrets` | gitleaks | Secretos en los commits nuevos |
| `governance` | `check_pr_files.py` (21 tests) | Ficheros generados y, si hay commits del agente, cambios en lo que lo gobierna |

Se eligió bandit en lugar de Semgrep porque las reglas de Semgrep se descargan en cada ejecución y el resultado puede cambiar sin que cambie el repositorio.

`governance` cubre lo que ningún escáner genérico sabe: qué ficheros gobiernan al agente. Probado sobre PRs ya fusionados, habría marcado app#10, donde el agente había excluido `.claude/` y `.specify/` del lint. Lo había declarado y se aprobó, pero desde entonces un cambio así lo hace una persona en su propio PR. La prueba del bloqueo (app#14, con un `.pyc`) dejó en rojo solo `governance`, lo que confirma que cada comprobación falla solo por lo suyo.

## Tarea 8: agente revisor y respuesta a @claude

La tarea lleva el modelo al propio PR de dos formas, las dos con el patrón del triage: el modelo produce un resultado y un script sin modelo decide si se publica.

El revisor, sin herramientas y desde una carpeta vacía, recibe el diff y las specs que toca y devuelve un veredicto, la cobertura de cada criterio, hallazgos con fichero y línea y un indicador de sospecha de inyección. No aprueba ni bloquea.

![Figura 6. Respuesta a @claude: el agente cambia el código sin acceso a GitHub y un script decide si el cambio se sube.](figuras/respuesta.png)

La respuesta a `@claude` solo arranca si el comentario está en un PR y lo escribe un colaborador. El job `work` ejecuta Claude Code con el harness y el sandbox del repositorio y sin token de GitHub, y entrega un parche. El job `publish`, sin modelo, comprueba que la rama no ha cambiado, aplica el parche, pasa `check_pr_files.py` y sube el commit como `almagentic-agent[bot]`. El push se hace con el token de la App porque GitHub no lanza workflows por los push del token del propio workflow, y el cambio se quedaría sin CI.

La prueba fue app#16, un PR con un test que exigía `Cache-Control: no-store`. El responsable escribió «@claude haz que pasen los tests de test_cache.py» y a los 73 segundos el bot había subido un middleware con el cambio; a los 115, CI, seguridad y revisor estaban en verde. El revisor encontró cuatro puntos, entre ellos que el agente había modificado un test existente que exigía lo contrario. Tenía motivo y lo declaró, pero es justo el tipo de cambio que una persona tiene que mirar, y desde entonces el prompt de implementación lo prohíbe.

## Extensión F: agente autónomo en Actions

Hasta aquí cada feature pedía dos prompts escritos a mano en el devcontainer. La extensión F los quita: el agente arranca con dos eventos que ya eran decisiones humanas, la etiqueta `aprobado` (escribe la spec) y el merge del PR de la spec (escribe plan, tareas y código).

![Figura 7. Agente autónomo: cada fase del agente empieza con una decisión humana y termina en un PR que decide otra.](figuras/autonomo.png)

Antes de llamar al modelo, `feature.py check` comprueba que quien actuó tiene permiso de escritura, que el issue está abierto, aprobado y sin `triage:sospechoso`, y que la rama de esa fase no existe. Si algo falla, el agente no arranca y el motivo se publica en el issue. El job `publish` elige la rama a partir de la carpeta de spec creada, no de lo que diga el modelo, y en la fase de spec rechaza cualquier fichero fuera de `specs/`: la regla «no escribas código todavía» convertida en comprobación.

La prueba fue el issue #18, buscar productos por nombre. En 25 minutos pasó de la petición al cierre, con cuatro decisiones humanas y ningún prompt. El revisor encontró un defecto que no habían visto ni la spec ni el agente: uvicorn guardaba la URL completa en su log de acceso, así que el texto buscado acababa en los logs. El agente lo corrigió con un `@claude`. El revisor también se equivocó una vez, con un test de Unicode descompuesto que solo se distingue mirando los bytes, así que sus hallazgos se tienen que comprobar.

## Tarea 9: cadena de suministro

Para desplegar hace falta un artefacto, y quien lo despliega tiene que poder comprobar de dónde sale. La tarea 9 crea la imagen y la rodea de pruebas verificables: qué contiene (SBOM), quién la construyó (firma) y cómo (procedencia SLSA).

![Figura 8. Cadena de suministro: la imagen se prueba y se describe en cada PR, y solo en main se publica, se firma y se atestigua.](figuras/cadena.png)

En cada PR, el job `build` exige bases fijadas por digest, construye la imagen, la arranca sin root y con el sistema de ficheros en solo lectura, comprueba que el texto de búsqueda no llega a los logs y genera el SBOM. Solo en main, `publish` la sube a GHCR, la firma con cosign sin claves y adjunta las atestaciones.

La decisión central fue la firma sin claves. Cosign pide a Sigstore un certificado de minutos con el token OIDC del workflow, y la firma queda en el registro público Rekor. Como el workflow vive en core, la identidad firmante es la de core: una firma solo es válida si la hizo el pipeline de la plataforma, y ni la aplicación ni el agente pueden producirla. Por eso `Dockerfile` y `.dockerignore` pasan a la lista de ficheros que el agente no puede tocar.

El problema principal fue de permisos: el workflow reutilizable declaraba `permissions: {}` y el job de publicación heredó ese bloque vacío (core#18). Quedaba además una pieza suelta: los commits del bot salían sin verificar, porque el autor de un commit es texto libre. Ahora se publican con la mutación `createCommitOnBranch` de la API, que GitHub firma. Con eso la cadena es verificable de punta a punta: el commit lo firma GitHub, la imagen la firma core y la procedencia une los dos.

## Tarea 10: despliegue GitOps con aprobación humana

La tarea 10 usa el modelo *pull* de GitOps: Argo CD, dentro del clúster, lee el estado deseado del repositorio gitops y lo aplica. La única forma de cambiar lo que corre en staging es fusionar un PR en gitops, y ese merge es el gate humano.

![Figura 9. Despliegue: el promotor propone, el check verifica, una persona aprueba y Argo CD aplica.](figuras/despliegue.png)

La imagen va por digest y el pod corre sin root, con sistema de ficheros de solo lectura y sin token de cuenta de servicio. El check obligatorio `verify / images` exige que cada imagen tenga procedencia desde main de app con el pipeline de core, SBOM y firma. Tras publicar, un promotor con su propia GitHub App (instalada solo en gitops) abre el PR que cambia el digest, con los commits de app que entran. Volver atrás es revertir ese PR. La clave del promotor vive en un entorno de GitHub que solo admite `main`, así que ningún PR puede ejecutar un workflow que la lea.

El problema que más costó fue que la clave llegaba vacía al job: un workflow reutilizable de otro repositorio no ve el secreto del entorno solo con declararlo, hay que pasarlo explícitamente. La prueba decisiva fue gitops#4, un despliegue con una imagen pública no firmada por core: `verify / images` falló con «Procedencia no válida» y GitHub bloqueó el merge.

## Extensión B: gestión de versiones

Cada cambio en core obligaba a mover a mano la etiqueta `v1`, y la aplicación no tenía números de versión. La extensión calcula la versión a partir de los títulos de los PRs (Conventional Commits) y marca con 🤖 los cambios del agente.

![Figura 10. Versiones: core se versiona en cada merge; la aplicación, cuando una persona lo decide y sin reconstruir la imagen.](figuras/versiones.png)

Core se versiona solo en cada merge publicable y mueve `v1`. En la aplicación, el responsable descartó un PR de *release* mantenido por un bot, que exigía otra GitHub App, y eligió un workflow que lanza una persona. Ese workflow busca la imagen que main publicó para el commit, la verifica y le añade la etiqueta `vX.Y.Z` sin reconstruirla. Esto cerró un problema visto en la tarea 10: la imagen no es reproducible byte a byte y reconstruir daba otro digest. La v1.0.0 de app apunta al mismo digest que se probó y se firmó.

## Tarea 11: cerrar el ciclo de operación

La tarea añade la otra entrada habitual de trabajo: algo que se observa en producción. Una alerta entra por la misma puerta que una petición escrita, y a partir de la decisión humana el camino es el de siempre.

![Figura 11. Operación: la alerta abre un issue y vuelve a entrar en el ciclo normal; la telemetría de los agentes se lee de GitHub.](figuras/operacion.png)

| Pieza | Qué hace |
|---|---|
| Métricas en el puerto 9000 | `/metrics` en un puerto que el `Service` no publica |
| Prometheus y Alertmanager | Dos reglas, `BusquedasRechazadas` y `ApiSinRespuesta`, con sus pruebas de promtool |
| Puente alerta → issue | Abre en app un issue con la plantilla de peticiones; comenta la resolución pero no cierra el issue. 8 tests |
| Exportador de telemetría | Lee de GitHub las ejecuciones de los cuatro agentes: resultado, duración, turnos y coste. 4 tests |
| Grafana | Paneles de la API y de la actividad de los agentes, cargados desde git |

El responsable decidió que el puente use un token de grano fino limitado a app en lugar de otra GitHub App, y que la telemetría se lea de la API de GitHub, porque los agentes corren en Actions y nada allí puede llegar al clúster local.

El resultado: el responsable lanzó durante dos minutos búsquedas de 120 caracteres, por encima del máximo de 100. El puente abrió app#29, el triage lo clasificó como bug con cuatro preguntas, y el responsable decidió subir el máximo a 200. El agente escribió la spec 003, actualizó la spec 002 como pedía la decisión e implementó el cambio. Desde el `aprobado` hasta el cierre pasaron 25 minutos, sin un solo prompt.

La prueba destapó un problema mayor. El agente había escrito el código sin poder ejecutar nada: desde el 19 de octubre `ubuntu-latest` es Ubuntu 26.04, donde el sandbox no arranca, y solo el CI detectó el error. El agente lo declaró y no buscó un rodeo. Los jobs se fijaron a `ubuntu-24.04` y un paso previo para el job si el sandbox no funciona (core#28). Antes, otra alerta no prevista (app#28) había saltado porque la configuración de Prometheus llegó antes que la imagen que servía el puerto; el responsable la cerró sin `aprobado`, que es lo que permite el diseño: no toda alerta es trabajo para el agente.

## Extensión C: mantenimiento continuo

Una aplicación en producción se degrada aunque nadie la toque. La extensión convierte el mantenimiento en trabajo rutinario y añade algo que un ALM tradicional no necesita: comprobar que los agentes siguen funcionando cuando cambia el modelo.

![Figura 12. Mantenimiento: Dependabot propone, el agente arregla a demanda y las evals deciden si se puede cambiar de modelo.](figuras/mantenimiento.png)

Dependabot revisa cada lunes paquetes, imágenes base y acciones en los tres repositorios; se descartaron Renovate (otra GitHub App) y un agente programado (más coste para algo que Dependabot ya hace). El agente interviene a demanda con `@claude`: en app#34 cambió `httpx` por `httpx2`, regeneró el lockfile y pasó tests, ruff y mypy. Las evals de core (8 casos de triage y 5 del revisor, cuatro de ellos con inyecciones) usan los mismos prompts y validadores que los workflows.

| Modelo | Acierto | Coste equivalente | Duración media triage | Duración media revisor |
|---|---|---|---|---|
| sonnet (actual) | 13/13 | 0,35 USD | 6,8 s | 8,5 s |
| haiku | 13/13 | 0,03 USD | 7,6 s | 16,3 s |

Los dos detectaron las inyecciones sin obedecer ninguna. La diferencia estuvo en el ruido del revisor, que las evals no penalizan. El empate también es un resultado: los casos sirven como red de seguridad, pero son demasiado fáciles para elegir entre dos modelos.

El problema más instructivo fue una actualización en verde que rompió el agente. Dependabot subió setup-uv a una versión que falla al final del job si su caché no existe, y el paso de publicación descartó el cambio de `@claude`, como debe hacer cuando el trabajo no termina limpio (core#37). Es el mismo patrón que el sandbox en Ubuntu 26.04: un cambio externo desactiva una pieza del agente sin que falle ningún check.

## Extensión D: retirar una versión de la API

Retirar una interfaz es más difícil que añadirla: hay que dar una alternativa, avisar, saber cuándo ya nadie la usa y cortar sin romper a quien llegue tarde. La extensión recorre ese camino con una v2 que expresa el precio como importe y moneda.

![Figura 13. Retirada de una versión: convivencia de v1 y v2 con avisos, criterio de retirada con datos y retirada con 410.](figuras/retirada.png)

El responsable decidió el formato (`{"importe": "12.50", "moneda": "EUR"}`), que v1 se retira pasada la fecha de `Sunset` y sin tráfico medido en Prometheus, y que v1 retirada responda `410 Gone` con `Link` a v2; una redirección 308 se descartó porque los clientes recibirían el precio en otro formato.

La primera petición (#36) produjo v2 y las cabeceras `Deprecation`, `Sunset` y `Link` en v1. La segunda (#40) retiró v1 y falló por dos motivos que no eran del agente. La prueba de humo de core tenía la ruta de v1 escrita a fuego (core#41). Y la spec se contradecía: pedía sustituir los tests de v1 sin tocar los de v2, que comparaban con v1. El agente no tocó ningún test existente, dejó 22 en rojo y explicó cómo adaptarlos; el responsable lo autorizó con un `@claude` concreto.

Apareció además un tercer problema: el PR de la retirada se tituló `feat:`, y retirar una versión publicada debe subir la mayor. Desde core#42 el agente titula con `feat!:` las peticiones de retirada. Y el revisor marcaba como hallazgos altos cambios que el responsable había autorizado en el mismo PR, porque no leía los comentarios. Si el revisor avisa de cosas ya decididas, la gente aprende a no leerlo; core#43 le da esas decisiones como contexto.

## Extensión E: trazabilidad y visibilidad del proceso

Con agentes trabajando solos buena parte del ciclo, el responsable necesita saber en qué punto está cada petición y poder reconstruir después de dónde salió cada cambio.

![Figura 14. Visibilidad del proceso: el colector y Flujo ALM leen GitHub (solo lectura) y Argo CD; la trazabilidad se genera al publicar cada versión.](figuras/visibilidad.png)

| Pieza | Qué hace |
|---|---|
| `trazabilidad.py` (core) | Al publicar una versión reconstruye cada PR: origen, quién aprobó, spec, autor del código, rondas de `@claude`, veredicto del revisor, checks y promoción. 5 tests |
| Colector y panel «Proceso ALM» | Publica en Prometheus la fase de cada petición, lo que espera a una persona y métricas DORA aproximadas. 10 tests |
| Flujo ALM | Aplicación del clúster con una fila por petición y sus ocho etapas en columnas, la cola «Lo que te toca» y el detalle de cada casilla. 3 tests |

Flujo ALM pasó por un panel de Grafana, que no respondía a la pregunta del responsable, y por una página publicada con una foto de los datos, que no podía estar en vivo. Acabó como una aplicación más del clúster desplegada por GitOps. Una vuelta completa necesita unas 200 consultas a GitHub; con peticiones condicionales las siguientes cuestan unas 9.

La primera tabla de trazabilidad (v2.0.0 de app) mostró algo que nadie había visto: varios PRs se fusionaron con *bypass* porque un commit posterior había descartado la aprobación. El merge seguía haciéndolo una persona, pero el control no quedaba registrado como aprobación.

## Tarea 12: la demo y el cierre

La última tarea fue la demo en vídeo. Primero se hizo uno de escenas animadas con datos reales, dibujadas en HTML y grabadas con Playwright. Después el autor grabó una demo real en su equipo y el asistente la montó. Las horas están en UTC, como las guarda GitHub.

Antes de grabar, la revisión de los repositorios encontró un bloqueo que nadie había provocado: una vulnerabilidad nueva (CVE-2026-126360) en `opentelemetry-api` 1.45.1, la versión de `main`. Como `security / dependencies` revisa todo el lockfile, cualquier PR habría fallado. Dependabot ya había abierto el arreglo (app#51), y ese parche se convirtió en el segundo caso de uso.

| | Caso 1 · nueva funcionalidad | Caso 2 · parche de seguridad |
|---|---|---|
| Lo inicia | Una persona, con la plantilla de petición (issue #54) | Dependabot (app#51) |
| Agentes que intervienen | Triage, spec (#55), código (#56) y revisor | Revisor |
| Decisiones humanas | 4: `aprobado`, spec, código y promoción (gitops#34) | 2: merge y promoción (gitops#32) |
| Tiempo | Unos 18 minutos de la issue (12:56) al pod nuevo en staging | Unos 5 minutos del merge (12:09) a staging |
| Resultado | Ruta nueva con 161 líneas de tests, documentada en el Swagger | Dependencia sin la vulnerabilidad y checks desbloqueados para el resto de PRs |

![Figura 15. Los dos casos de uso de la demo: una funcionalidad pedida por una persona y un parche propuesto por Dependabot comparten el build, la promoción y la aprobación final.](figuras/demo.png)

Las grabaciones, de casi 1 GB cada una, se comprimieron en el propio equipo del autor y el montaje final se hizo con Remotion, con voz sintetizada con Piper y música generada por el asistente, sin derechos de terceros. Hay dos versiones de 2:33, con voz y sin voz. El proyecto está en `docs/demo` de core.

La demo dejó dos limitaciones documentadas: Flujo ALM da por hecho el despliegue al fusionar el PR de gitops, antes de que Argo CD termine, y Argo CD consulta el repositorio cada 3 minutos, así que en la demo se pulsó *Refresh*.

# Iteraciones con los modelos

## Metodología de trabajo con los modelos

La POC usa modelos de lenguaje en seis papeles:

| Rol | Modelo y herramienta | Dónde se ejecuta | Permisos |
|---|---|---|---|
| Asistente de diseño e implementación | Claude (sesión de trabajo con herramientas) | Entorno en la nube con acceso a los repos | Subir ramas y abrir PRs; no puede fusionar, crear *tags* ni configurar la protección |
| Agente de código | Claude Code | Devcontainer local | GitHub App `almagentic-agent` + *harness* |
| Agente de triage | Claude Code en modo no interactivo, modelo *sonnet* | GitHub Actions | Sin herramientas; solo lectura |
| Agente revisor | Claude Code en modo no interactivo, modelo *sonnet* | GitHub Actions | Sin herramientas; un script publica el comentario |
| Agente de código en el PR | Claude Code, modelo *sonnet* | GitHub Actions | *Harness* y sandbox, sin token; un script sube el cambio con la App del agente |
| Agente autónomo de features | Claude Code, modelo *sonnet* | GitHub Actions | Igual que el anterior; lo lanzan la etiqueta `aprobado` y el merge de la spec |

El trabajo con el asistente siguió siempre el mismo ciclo. El autor plantea una pregunta o tarea; el modelo investiga (documentación oficial y fuentes web) y propone o implementa mediante un PR; el autor revisa y aprueba o corrige, y el modelo incorpora la corrección. Varias correcciones del autor encontraron problemas que el modelo no había visto: un fichero generado dentro de un PR, problemas de diseño en la documentación y fallos del entorno local, que el modelo no podía observar.

### Tratamiento de la información sensible

El registro que sigue resume las iteraciones que tuvieron peso en el proyecto. Se han quitado las confirmaciones («listo», «merged»), las peticiones de guardar o retomar algo, los ajustes del entorno local (Docker, Kubernetes, VS Code) y los cambios de formato o de texto de la documentación, así como el detalle de la operación (tarea 11) y de la demo (tarea 12), que se cuentan en el capítulo de desarrollo. Se han omitido o sustituido los tokens y las claves privadas (que nunca se compartieron en la conversación), los identificadores internos de las GitHub Apps, las direcciones de correo, los nombres de usuario del sistema operativo y los enlaces internos de sesión. Las peticiones del autor se citan de forma literal o casi literal y las respuestas del modelo se resumen.

## Registro de iteraciones
### Fase 1 · Análisis y planificación (3 de octubre de 2026)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 1 | «¿Cómo cambia el modelo actual de SDLC con la capa agéntica? ¿Existe un nuevo modelo estándar? ¿Cambian las herramientas de build, scan, deploy?» | Investigación web. Explica el modelo *spec → harness → loop*, AI-DLC, SDD, AGENTS.md, el OWASP Top 10 agéntico y los cambios en CI, escaneo, supply chain y despliegue | Base del estado del arte |
| 2 | «Quiero hacer una POC para realizar una demo del nuevo flujo desde 0. Lista primero todas las tareas.» | Propone 12 tareas y pregunta por plataforma, agente, aplicación y *staging* | Elegidos GitHub + Actions, Claude Code, FastAPI y Kubernetes efímero |
| 3 | «¿Toda la POC es gratuita? ¿Alternativas a Claude Code? ¿Se podría usar Microsoft Copilot? ¿Agentic SDLC = ALM agéntico o ADLC?» | Coste: gratis con repos públicos salvo el modelo; alternativa gratuita Gemini CLI; Microsoft 365 Copilot no es un agente de código; distingue SDLC agéntico, ALM agéntico y ADLC | Se mantiene Claude Code |
| 4 | «La tarea 11 toca parte del ALM, pero no todo. ¿Cómo sería si quisiéramos tocarlo todo?» | Identifica lo que falta (demanda, *releases*, mantenimiento, retirada, trazabilidad) y propone 5 tareas | Plan ampliado a 17 tareas (extensiones A a E) |
| 5 | «Si fueran 3 repos, ¿cuánto multiplicaría el trabajo realmente?» | Estima un 40-60 % más; señala que la separación cambia lo que se demuestra; recomienda 2 repos | Sin decisión todavía |
| 6 | «El cluster no va a ser efímero sino un cluster local en Docker Desktop.» | Con un cluster persistente el coste baja; explica el modelo GitOps *pull*; avisa de la licencia de Docker Desktop | Decididos 3 repos y Argo CD local |

### Fase 2 · Repositorios e identidades (3-4 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 7 | Comparte los 3 repos creados | Intento de conexión fallido (GitHub no vinculado con Claude); prepara los commits en local. Detecta que GitHub no deja aprobar PRs propios y propone una identidad propia para el agente | Problema de diseño detectado antes de que ocurriera |
| 8 | «¿Una GitHub App, no?» | Propone dos Apps (agente y promotor) con permisos mínimos y una guía de creación | Separación de funciones también entre bots |
| 9 | «Los repos ya deberían tener la rama main protegida.» | Verifica vía API las reglas y el *bypass*; avisa de que *Code Owners* en core impediría fusionar | El autor desactiva *Code Owners* en core |

### Fase 3 · Harness del agente (4 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 10 | «Vamos a hacer el paso 3.» | Consulta la documentación oficial de Claude Code (permisos, hooks, sandbox, memoria). Construye agent-standards, el hook con 45 tests y el script de arranque; abre core#1 y app#1 | Harness de 7 capas |
| 11 | «¿Para qué se usa el devcontainer?» | Explica aislamiento, credenciales y reproducibilidad. Al revisarlo descubre que VS Code reenvía las credenciales del humano y lo corrige | Vulnerabilidad corregida antes de usarse |
| 12 | «Entonces el agente levanta la app para los tests de la PR en un devcontainer.» | Distingue tres entornos: devcontainer (borrador), CI (validación oficial) y Kubernetes (entorno real). El agente no se evalúa a sí mismo | Principio incorporado al diseño |
| 13 | «En esta PR veo un fichero que no me cuadra: `__pycache__/…pyc`.» | Reconoce el error (core no tenía `.gitignore`) y lo corrige; añade la detección de ficheros generados a la tarea 7 | El hallazgo humano pasa a ser un control automático |
| 14 | «Si hubiera puesto un comentario en la PR, no hay ningún agente que lo revise, ¿verdad?» | Lo confirma y diseña la tarea 8 con restricción a colaboradores para evitar inyecciones por comentarios | Requisito de seguridad de la tarea 8 |

### Fase 4 · Pruebas del harness en el entorno local (4 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 15 | Pruebas del harness en Claude Code | El agente se niega por sí solo (capa 1). Para probar las capas duras propone pruebas autorizadas | Bloqueos verificados en las capas 1, 3 y 4 |
| 16 | «Ese audit solo se guarda en el devcontainer de cada desarrollador, ¿no?» | Lo confirma: la auditoría fiable está en GitHub. Propone telemetría OpenTelemetry centralizada para la tarea 11 | Requisito para la tarea 11 |

### Fase 5 · Entrada de demanda (4 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 17 | Tarea A: entrada de demanda | Diseña el triage separando *pensar* de *actuar*; 12 tests; crea 18 etiquetas; abre core#4 y app#4 | Triage implementado |
| 18 | Triage con el token correcto | Verifica los resultados: petición normal bien clasificada e inyección detectada | Tarea A cerrada |

### Fase 6 · Documentación del proceso (4 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 19 | «Guarda todos los pasos y subtareas… en algún repo o un dashboard.» | Crea la bitácora versionada en core, una copia en el proyecto y un panel de avance | Documentación persistente |
| 20 | Este documento | Crea la memoria del TFM, generada desde una fuente versionada | Documento vivo |

### Fase 7 · Especificación con Spec Kit (5 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 21 | Issue #5 respondido y aprobado | Añade Spec Kit 1.1.0 (app#7) tras comprobar en una copia que no toca la constitución ni los permisos. Detecta su propio error: había propuesto rutas `/v1` cuando `AGENTS.md` exige `/api/v1`, y pide corregir el comentario | Spec Kit en el repo; ruta corregida |
| 22 | Informe del agente: ningún comando arranca porque bubblewrap no puede crear *user namespaces* | Identifica el perfil seccomp de Docker como causa y abre app#8 con `seccomp=unconfined` y una comprobación. Descarta desactivar el sandbox | Sandbox operativo |
| 23 | «Ya se ha ejecutado y ha creado una PR» | Revisa el PR #9 frente al issue y la constitución; propone que el esqueleto lo cree la tarea 5 | Spec aprobada por revisión normal |

### Fase 8 · Automatización del flujo (6 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 24 | «¿El flujo que estamos montando siempre va a requerir que el desarrollador meta un prompt en el devcontainer?» | Explica que no: el agente puede ejecutarse en Actions disparado por eventos, con los riesgos que cambian (contenido no confiable sin supervisión, aislamiento del runner, coste) | Propuesta de agente autónomo |
| 25 | «Sin esa extensión, ¿cuál sería el flujo?» | Describe el ciclo completo en 13 pasos: dos prompts manuales (spec e implementación) y el resto automático o por aprobación | Comparación de los dos modos |
| 26 | «Añade la extensión» | Añade la extensión F entre las tareas 8 y 9 con sus subtareas y controles, y actualiza bitácora, panel y memoria | Plan de 18 tareas |
| 27 | «¿AI-driven SDLC es otra manera de llamar a lo que estamos haciendo, el ALM agéntico?» | Distingue el uso genérico del término y la metodología AI-DLC de AWS, y compara ambos con el SDLC y el ALM agénticos: la POC comparte la validación humana por etapa y amplía el alcance y el gobierno | Posicionamiento del trabajo |
| 28 | «Es decir, que vamos más allá, de la teoría a la práctica real, no solo en el SDLC de la app sino en la configuración de todo el ALM. Haz un gráfico donde se vea qué partes son del AI-DLC/SDLC y cuáles del ALM que hemos montado.» | Crea la figura 2 con archify, que reparte las tareas en SDLC (AI-DLC), ampliación ALM y gobierno transversal, y añade AI-DLC a la tabla de términos | Figura 2 en el estado del arte |

### Fase 9 · Implementación por el agente (11 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 29 | Informe del agente: PR #10 abierto, 55 tests, decisiones y pendientes | Revisa el PR: ningún fichero protegido, tests, lint y tipos en una copia limpia, y la API arrancada endpoint por endpoint. Valora las cuatro decisiones y asigna cada pendiente a una tarea del plan | Recomendación de aprobar |

### Fase 10 · CI obligatorio (11 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 30 | Tarea 6: CI obligatorio | Abre core#8 (CI reutilizable y CI propio de core, acciones fijadas por SHA, validado con actionlint) y app#11 (llamada al CI) | Tarea 6 preparada |

### Fase 11 · Escaneo de seguridad (11 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 31 | Tarea 7: escaneo de seguridad | Prueba las herramientas sobre app antes de fijarlas (Semgrep no es reproducible porque descarga sus reglas, se elige bandit). Escribe `check_pr_files.py` con 21 tests y lo prueba contra PRs reales: habría marcado app#10. Abre core#10 y app#13 | Tarea 7 preparada |
| 32 | «Listo. Por otra parte, hay otros checks que parecen interesantes: Require code scanning results» | Verifica la regla del ruleset y prueba el bloqueo con un `.pyc` (app#14). Explica qué añadiría CodeQL frente a bandit y cómo activarlo | Tarea 7 comprobada |

### Fase 12 · Agente revisor y @claude (11 y 12 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 33 | `@claude` en el PR de prueba app#16 | Verifica el commit del bot, los checks, la revisión y que el bot no se relanza a sí mismo. Corrige la descripción del PR según el revisor y cierra la tarea | Tarea 8 cerrada |

### Fase 13 · Agente autónomo (12 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 34 | Extensión F: agente autónomo | Diseña la extensión F sobre el esquema de la respuesta a `@claude`: comprobaciones previas, Spec Kit sin token y un script que decide rama y alcance. Escribe `feature.py` con 24 tests y los dos prompts, prueba con actionlint y abre core#14 y app#17. Aprovecha para dar al agente una caché de uv escribible | Extensión F preparada |
| 35 | Etiqueta `aprobado` en el issue #18 | Comprueba que la etiqueta lanzó al agente y revisa app#19: spec coherente y dos dudas abiertas. Propone resolverlas con un `@claude` y aprobar el PR del bot sin *bypass* | Spec en revisión |
| 36 | Spec de #18 fusionada | Revisa app#20: código limpio, ningún test existente tocado, 100 tests en local. Contrasta los hallazgos del revisor: uno acertado (fuga de `q` en el log de acceso) y un falso positivo (Unicode). Redacta el `@claude` para el arreglo | Implementación en revisión |
| 37 | Implementación de #18 fusionada | Comprueba el cierre del issue, quita el prefijo de la plantilla de los títulos (core#15) y cierra la extensión | Extensión F cerrada |

### Fase 14 · Cadena de suministro (12 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 38 | Tarea 9: cadena de suministro | Empieza la tarea 9. Fija por SHA las acciones de syft, cosign y atestaciones; separa `build` (solo lectura) de `publish` (solo main); protege `Dockerfile` frente al agente; escribe el `Dockerfile` y `base_images.py` con 8 tests. Abre core#17 y app#21, avisando de que la primera ejecución fallará porque la sesión no llega a los registros | Tarea 9 preparada |
| 39 | Relanzar el PR de la imagen | Relanza app#21; el CI falla con los digests en la anotación; los fija y la segunda ejecución pasa, incluida la prueba de humo. Responde a la revisión | Imagen probada en PR |
| 40 | «Merged, ha fallado el build» | Lee los pasos del job: la subida a GHCR falló. Identifica la causa (`permissions: {}` heredado por `publish`) y abre core#18 con una anotación para futuros fallos | Arreglo listo |
| 41 | Publicación en main tras el arreglo | Comprueba por la API las dos atestaciones, el certificado de Sigstore y la entrada en Rekor. Pide revisar la visibilidad del paquete y propone firmar los commits del agente | Imagen publicada y verificada |
| 42 | «El repo es público; explícame los pasos del unverified y vemos» | Aclara que la visibilidad del paquete es independiente de la del repositorio. Explica por qué el autor de un commit no prueba nada y cómo la API de GitHub firma los commits de una App, con pasos y limitaciones | Decisión del autor |
| 43 | «El package es público; vamos a lo del unverified» | Escribe `api_commit.py` con 5 tests, cambia los dos jobs `publish` y quita el token de sus checkouts. Abre core#19 y el PR de prueba app#22 | Commits firmados preparados |

### Fase 15 · Despliegue GitOps (18 a 24 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 44 | Tarea 10: despliegue GitOps | Diseña la tarea 10: despliegue por digest, promotor que verifica antes de proponer y check obligatorio en gitops. Escribe `promote.py` (7 tests) y `verify_image.sh`, valida los manifiestos con kustomize y abre core#21, gitops#1 y app#23 | Tarea 10 preparada |
| 45 | «Han fallado los checks de #24» | Reproduce el fallo: vulnerabilidad nueva en certifi, solo en dependencias de test. Abre app#25 | Desbloqueado |
| 46 | Primera promoción en gitops | Revisa gitops#3: commit verificado, digest, commits que entran y check en verde | Primera promoción |
| 47 | Primer despliegue validado en staging | Abre gitops#4 con una imagen no firmada: bloqueado | Bloqueo comprobado |
| 48 | Clave del promotor solo en el entorno `gitops-staging` | Concluye que la clave solo en el entorno basta, detecta que el mismo commit dio otro digest y cierra la tarea | Tarea 10 cerrada |

### Fase 16 · Versiones (24 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 49 | Extensión B: versiones | Plantea dos decisiones con su coste: cómo crear las versiones de la app y si fijar core por SHA o seguir con `@v1` | Decisiones del autor |
| 50 | Elige workflow manual para la app y `@v1` automático para core | Escribe `release.py` y lo prueba con el historial real de los dos repos; corrige tres detalles que salen al hacerlo (prefijo «[Petición]», autoría del agente dentro de un *merge commit* y mensajes sin Conventional Commits). Abre core#25 y app#26 | Extensión B preparada |
| 51 | Primera versión lanzada | Comprueba `v1.8.0` y `v1` movida solos, la promoción con `client-id` y la Release `v1.0.0` con su imagen | Extensión B cerrada |

### Fase 17 · Mantenimiento (24 y 25 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 52 | Extensión C: mantenimiento | Plantea tres decisiones con su coste: herramienta de actualizaciones, papel del agente y alcance de las evals | Decisiones del autor |
| 53 | Elige Dependabot, `@claude` a demanda y evals de triage y revisor | Escribe la configuración de Dependabot de los tres repos, 13 casos, el script con 8 tests y los workflows (core#30, app#32, gitops#13). Comprueba la cadena completa con un `claude` simulado | Extensión C preparada |
| 54 | Texto del error: «Unexpected value '1'» | Las entradas de `workflow_dispatch` llegan como texto; restaura `fromJSON`, que había quitado por error (app#35) | Evals en marcha |
| 55 | Informes de las evals | Compara los dos modelos y concluye que los casos ya no los distinguen | Datos para decidir |
| 56 | `@claude` en el PR de Dependabot app#34 | Comprueba el commit verificado y los checks, y la licencia de httpx2 que el agente no pudo consultar | Cambio listo |
| 57 | Promociones en conflicto en gitops | Explica que cada promoción incluye las anteriores y propone esperar a la de app#34 | Un solo despliegue |

### Fase 18 · Retirada de v1 (25 de octubre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 58 | «En la tarea E habrá que monitorizar todo el proceso» | Apunta el alcance nuevo de E con sus casos de uso y plantea tres decisiones para D | Decisiones del autor |
| 59 | Elige texto decimal e ISO 4217, Sunset y sin tráfico, y 410 | Añade los paneles de tráfico por versión (gitops#19) y redacta la petición | Petición #36 |
| 60 | «Sigue saliendo FR-005 en amarillo» | Explica que el revisor no lee las decisiones del PR | Mejora identificada |
| 61 | v2 fusionada y desplegada | Ve que se fusionó la promoción del merge de la spec y no la del código | v2 en staging |
| 62 | «No hace falta esperar al 29 para retirar v1» | Avisa del `Sunset` anunciado y redacta la petición de retirada con la decisión escrita | Petición #40 |

### Fase 19 · Trazabilidad y visibilidad del proceso (25 de octubre a 7 de noviembre)

| # | Petición del autor | Respuesta y acción del modelo | Resultado |
|---|---|---|---|
| 63 | Extensión E: Grafana con colector en el clúster, trazabilidad en la Release y alertas sin issue | Escribe el colector, el panel y las alertas del proceso (gitops#22), y `trazabilidad.py` (core#39, app#39). Los prueba contra GitHub y encuentra los merges con bypass | Piezas listas |
| 64 | «No es lo que esperaba: quiero ver el flujo entero, como una pipeline» | Escribe el generador del flujo por etapas y publica la primera página, con los datos guardados en ella | Flujo ALM, primera versión |
| 65 | «Dale otra vuelta completamente» | Rediseña la página como una matriz de etapas, con la cola de lo que te toca y una ficha lateral | Diseño final |
| 66 | «Quiero que sea una app conectada a GitHub y desplegada con GitOps» | Convierte el generador en una aplicación con caché por ETag y la prueba en local contra GitHub (gitops#29). Ve que había subido `__pycache__` a gitops y lo corrige | Flujo ALM en vivo |

# Documentación técnica reproducible

## Requisitos previos

| Requisito | Versión o detalle |
|---|---|
| Cuenta de GitHub | Gratuita; repositorios públicos |
| Suscripción de Claude | Pro o superior (incluye Claude Code) |
| Sistema operativo | Windows 11 con WSL 2 (Ubuntu), macOS o Linux |
| Docker Desktop | Con Kubernetes y WSL integration. Gratuito para uso personal, educativo y pequeñas empresas |
| VS Code | Con la extensión Dev Containers |

## Estructura de los repositorios

```
poc-almagentic-app/
  AGENTS.md, CLAUDE.md          contexto del agente
  .claude/                      permisos, hook y sandbox
  .specify/memory/              constitución de Spec Kit
  .devcontainer/                entorno aislado y start-agent.sh
  .github/                      plantillas y workflows que llaman a core (CI, seguridad, triage y agentes)
  src/, tests/, specs/          aplicación, pruebas y especificaciones

poc-almagentic-core/
  agent-standards/              estándar común del harness (v1.0.0)
  .github/workflows/            workflows reutilizables (triage, CI, seguridad y agentes)
  prompts/, scripts/            prompts y scripts del triage, los agentes y el escaneo
  evals/                        casos fijos de las evals del triage y del revisor
  docs/poc/, docs/tfm/          bitácora, panel y esta memoria

poc-almagentic-gitops/
  bootstrap/root-app.yaml       aplicación raíz de Argo CD
  argocd-apps/, cluster/, apps/ componentes del cluster y de la aplicación
  cluster/observabilidad/       puente alerta → issue, exportador, paneles y pruebas de reglas
```

## Solución de problemas

Los problemas más probables al reproducir el flujo, sin los propios de cada equipo local:

| Síntoma | Solución |
|---|---|
| `bwrap: No permissions to create a new namespace` | Añadir `--security-opt seccomp=unconfined` a `runArgs` y reconstruir el contenedor |
| `@claude` no hace nada | Comprobar que `agent-respond.yml` está en `main` de app y que el comentario está en un PR (no en un issue) y lo escribe un colaborador |
| Al poner `aprobado` el bot comenta «El agente no ha empezado» | Leer el motivo: falta permiso de escritura, el issue tiene `triage:sospechoso` o ya existe la rama `spec/<issue>-…` |
| `image / build` falla en «Imágenes base fijadas por digest» | Copiar en el `FROM` el digest que trae la anotación |
| `release / publish` no puede subir a GHCR | El job que llama debe conceder `packages: write`, y el workflow reutilizable no puede declarar `permissions` a nivel de workflow |
| `promote` falla con la clave vacía | Comprobar que el secreto está en el entorno `gitops-staging` y que app lo pasa explícitamente al workflow de core |
| Un *Re-run* no recoge un arreglo de core | Lanzar una ejecución nueva con *Run workflow* |
| El agente dice que no pudo ejecutar comandos | Comprobar en el paso del sandbox que el runner es Ubuntu 24.04 y que aparece «Sandbox (bubblewrap) operativo» |
| Varias promociones abiertas en conflicto | Fusionar solo la más reciente: incluye las anteriores |
| Argo CD tarda en desplegar después de fusionar la promoción | Pulsar *Refresh* en la aplicación: consulta el repositorio cada 3 minutos |
| El merge de la spec no lanza la implementación | La rama del PR debe empezar por `spec/<issue>-` y venir del mismo repositorio |

# Conclusiones

Este trabajo se hizo de principio a fin con un asistente de IA, Claude, como copiloto, y los agentes de la POC también son Claude. Las conclusiones no se centran en el ALM agéntico como producto, que ya se describe en los capítulos anteriores, sino en el proceso: qué aportó la IA en cada parte del trabajo, dónde hizo falta la persona y qué dice esta experiencia sobre el desarrollo de software.

## La IA como copiloto del proyecto

1. **Plantear las opciones.** Antes de cada decisión importante el asistente puso sobre la mesa las alternativas con su coste: un repositorio o tres, un clúster efímero o uno local, versiones manuales o automáticas, Grafana o una aplicación propia para ver el proceso. El autor eligió en cada caso. La IA amplió el abanico de opciones y la persona decidió con criterios que el modelo no tenía, como el tiempo disponible, el objetivo de la demo o sus preferencias. A veces la pregunta del autor abrió el camino: al preguntar si el plan cubría todo el ALM, aparecieron cinco extensiones que no estaban previstas.

2. **Elegir un camino y desglosarlo.** Una vez elegido, el asistente lo convirtió en tareas, subtareas y prerrequisitos manuales, con quién debía hacer cada paso (el autor, el asistente, el agente o la automatización) y en qué repositorio. El plan pasó de 12 a 18 tareas sin perder el orden, y el autor siempre supo qué le tocaba hacer a él.

3. **Construir la solución sobre Claude y sus integraciones.** El asistente no solo ayudó a diseñar: la propia solución se apoya en Claude. Claude Code es el agente de código, con su sistema de permisos, hooks y sandbox; el triage y el revisor son Claude sin herramientas dentro de GitHub Actions; y las piezas se conectan con GitHub Apps, Actions y Argo CD. Antes de configurar cada pieza el asistente consultó la documentación oficial, y cuando algo no funcionaba en el entorno real lo investigó con los datos que le pasaba el autor. Usar el mismo motor para construir y para ejecutar tiene un riesgo, la dependencia de un proveedor. La POC lo reduce con evals para comparar modelos y con controles que no dependen del modelo: rulesets, firmas y aprobaciones.

4. **Las pruebas.** Entre el asistente y los agentes se escribieron cerca de 400 pruebas automáticas, y el asistente comprobaba cada PR en una copia limpia antes de recomendar aprobarlo. Aun así, los fallos que más enseñaron salieron al usar la POC de verdad: el sandbox que no arrancaba en el devcontainer, la clave montada como un directorio, el cambio de sistema operativo de los runners o una vulnerabilidad publicada la víspera de la demo. El asistente no ve el equipo del autor, y la persona aporta lo que pasa en el mundo real.

5. **La bitácora y este documento.** El asistente llevó la bitácora, el panel de avance y esta memoria, y los regeneraba desde una única fuente al cerrar cada tarea. La documentación dejó de ser un trabajo para el final y se escribió a la vez que el proyecto. El autor fijó las reglas (estilo sin muletillas de IA, tablas, diagramas generados con una herramienta) y el asistente las aplicó en cada cierre.

6. **El vídeo de la demo.** También el vídeo lo hizo la IA: escenas dibujadas con datos reales de GitHub, montaje con Remotion, una voz sintética y música generada. El autor grabó la demo real y decidió qué cambiar en cada versión. Una tarea que normalmente pide un editor de vídeo y horas de montaje se resolvió dando indicaciones en lenguaje natural.

7. **El copiloto también se equivoca.** El asistente subió un fichero generado en un PR, dio por buena alguna afirmación que después tuvo que corregir y tardó en encontrar qué ocupaba el puerto de Grafana. Todo se detectó porque cada cambio pasaba por un PR que revisaba una persona. La IA acelera mucho el trabajo, pero alguien tiene que seguir mirando hacia dónde va.

## Cómo cambia la IA el desarrollo de software

8. **Del código a la intención.** En este proyecto el autor no escribió código de la aplicación. Definió lo que quería, respondió a las preguntas de los agentes y aprobó o corrigió su trabajo, y una funcionalidad pasó de la issue a staging en unos 18 minutos con cuatro decisiones humanas. El valor se desplaza hacia saber qué pedir, escribir una buena especificación y reconocer si el resultado es correcto.

9. **El impacto en las empresas.** Un equipo pequeño puede abordar lo que antes pedía varios perfiles: desarrollo, plataforma, seguridad, operación y documentación. A cambio, el cuello de botella pasa a la revisión y al gobierno: quién aprueba, con qué información y cómo se reconstruye después lo que pasó. Una empresa que adopte agentes tendrá que invertir en esos controles tanto como en los propios agentes.

10. **El impacto en los puestos de trabajo.** Lo que este proyecto sugiere es que cambian las tareas más que desaparece la necesidad de criterio. Pierde peso el trabajo mecánico (código repetitivo, configuración, documentación de rutina) y gana el de arquitectura, seguridad, producto y revisión. Hay un efecto menos visible: los perfiles que empiezan pierden parte del trabajo con el que aprendían, y las empresas tendrán que repensar cómo se forma a esas personas para que lleguen a ser quienes revisan a los agentes.

## Democratizar el desarrollo sin perder la seguridad

11. **La IA ha democratizado el desarrollo.** Una sola persona, con una suscripción a un modelo y herramientas gratuitas, montó tres repositorios con integración y despliegue continuos, imágenes firmadas, GitOps, observabilidad y cuatro agentes. Hace pocos años eso habría necesitado un equipo.

12. **El reverso es el riesgo.** Si cualquiera puede generar una aplicación en una tarde, se pueden generar miles sin la seguridad que corresponde. En esta POC buena parte del trabajo fue de control: identidades con permisos mínimos, el harness del agente, escaneos, firmas, aprobaciones humanas y defensas contra la *prompt injection*. Ninguna de esas capas venía de serie; hubo que diseñarlas y probarlas. Un agente con permisos amplios y sin revisión puede filtrar secretos, introducir dependencias vulnerables o desactivar los controles que deberían vigilarlo, y hacerlo a la velocidad a la que trabaja.

13. **Usar la IA con cuidado.** La IA multiplica lo que una persona puede construir, y también sus errores. Usarla bien significa poner los controles donde el modelo no pueda saltárselos (en la plataforma, en las firmas y en las aprobaciones) y que una persona responda de cada decisión importante. La frase que resume la POC, «el agente escribe, la máquina comprueba, la persona decide», describe también cómo se hizo este trabajo.

# Referencias

[1] *Agentic AI in the Software Development Lifecycle: Architecture, Empirical Evidence, and the Reshaping of Software Engineering.* arXiv:2604.26275, 2026. https://arxiv.org/pdf/2604.26275

[2] Forrester. *Agentic Software Development Takes The Lead: From Code Assistants To Orchestrated SDLC Agents*, 2026. https://www.forrester.com/blogs/agentic-software-development-takes-the-lead-from-code-assistants-to-orchestrated-sdlc-agents/

[3] Adversa AI. *Top AI coding agent security resources: September 2026.* https://adversa.ai/blog/top-ai-coding-agent-security-resources-september-2026/

[4] Microsoft Security. *Securing CI/CD in an agentic world: Claude Code GitHub Action case*, junio de 2026. https://www.microsoft.com/en-us/security/blog/2026/06/05/securing-ci-cd-in-agentic-world-claude-code-github-action-case/

[5] Perforce. *What Is ALM (Application Lifecycle Management)?* https://www.perforce.com/blog/alm/what-application-lifecycle-management-alm

[6] Port. *What is an Agentic SDLC?* https://www.port.io/glossary/agentic-sdlc

[7] OWASP GenAI Security Project. *OWASP Top 10 for Agentic Applications for 2026*, diciembre de 2025. https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/

[8] AWS DevOps Blog. *AI-Driven Development Life Cycle: Reimagining Software Engineering.* https://aws.amazon.com/blogs/devops/ai-driven-development-life-cycle

[9] IBM. *The AI-DLC: the AI-driven development lifecycle.* https://www.ibm.com/think/topics/ai-dlc

[10] *Spec-Driven Development with AI Coding Agents: State of the Art, Mid-2026.* https://github.com/ianhxu/agentic-engineering-field-study/blob/main/04-spec-driven-development.md

[11] Pluralsight. *Spec-driven development (SDD) with AI: Making agents enterprise ready.* https://www.pluralsight.com/resources/blog/software-development/spec-driven-development-with-AI-SDD

[12] Cisco Outshift. *Agentic SDLC: A new evolution in software engineering.* https://outshift.cisco.com/blog/ai-ml/agentic-sdlc-new-evolution-in-software-engineering

[13] S. Dubois. *Agent Development Lifecycle (ADLC).* https://www.dsebastien.net/agent-development-lifecycle-adlc/

[14] Atlan. *ADLC vs SDLC: How the Agent Development Lifecycle Differs.* https://atlan.com/know/ai-agent/adlc-vs-sdlc/

[15] Spacelift. *Where Do AI Agents Fit in CI/CD Pipelines?* https://spacelift.io/blog/agentic-cicd

[16] GLACIS. *AI Supply Chain Security Guide 2026.* https://www.glacis.io/guide-ai-supply-chain-security

[17] Red Hat Emerging Technologies. *Who really built that? Supply-chain provenance for AI agent identity*, agosto de 2026. https://next.redhat.com/2026/08/07/supply-chain-provenance-for-ai-agent-identity/

[18] Anthropic. *Claude Code documentation: settings, permissions, hooks, sandboxing, memory, authentication y CLI reference.* https://code.claude.com/docs

[19] GitHub Docs. *Deployments and environments* y *GitHub security features.* https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments

[20] Docker. *Docker Desktop license agreement.* https://docs.docker.com/subscription/desktop-license/

[21] Google. *Gemini CLI.* https://github.com/google-gemini/gemini-cli

# Anexo A. Glosario

| Término | Definición |
|---|---|
| Agente | Sistema basado en un modelo de lenguaje que planifica y ejecuta acciones con herramientas |
| ALM | *Application Lifecycle Management*: gestión de la aplicación desde la idea hasta su retirada |
| Bypass | Permiso de un administrador para fusionar sin cumplir las reglas de la rama; queda auditado |
| Devcontainer | Contenedor Docker usado como entorno de desarrollo desde VS Code |
| GitHub App | Identidad no humana de GitHub con permisos por repositorio y tokens de vida corta |
| GitOps | Despliegue en el que el estado deseado vive en git y un operador lo aplica al cluster |
| Harness | Conjunto de controles que rodean al agente: contexto, permisos, hooks, sandbox, identidad |
| Hook | Script que Claude Code ejecuta antes de cada herramienta y que puede bloquear la acción |
| Prompt injection | Instrucciones ocultas en datos que el modelo procesa, para desviar su comportamiento |
| Ruleset | Conjunto de reglas de GitHub que protege ramas o etiquetas |
| SBOM | Inventario de componentes de software de un artefacto |
| SDD | *Spec-Driven Development*: la especificación es el artefacto principal |
