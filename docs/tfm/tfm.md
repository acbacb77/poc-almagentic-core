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

## Tareas 1 y 2: alcance, repositorios e identidades

Tras decidir el stack (tabla de decisiones del capítulo 4), se crearon los tres repositorios con su estructura base: README, devcontainer, CODEOWNERS y el *bootstrap* de Argo CD (una *Application* raíz que gestiona el resto de componentes del cluster desde el propio repositorio). Se configuró un *ruleset* en la rama principal de cada repositorio y se crearon dos GitHub Apps con permisos mínimos, cada una instalada en un único repositorio.

Un hallazgo temprano condicionó el diseño: GitHub no permite aprobar un PR propio. Si el agente trabajara con la cuenta del humano, sus PRs saldrían a nombre de este y la aprobación humana sería imposible. Por eso la identidad propia del agente, además de ser una buena práctica de seguridad, es lo que permite que exista la aprobación humana.

## Tarea 3: el harness del agente

El *harness* es el conjunto de controles que rodean al agente de código. Tiene siete capas, desde las que solo orientan al agente hasta las que impone la plataforma. La figura 4 sigue el camino de una acción: el contexto orienta al agente, los permisos y el hook pueden bloquearla en local, y GitHub aplica la identidad y la protección de la rama cuando la acción llega al repositorio.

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

Claude Code aplica las capas 1 a 5 dentro del devcontainer. Las capas 6 y 7 las impone GitHub y siguen funcionando aunque el agente consiga saltarse las anteriores, que es lo que pide el principio de defensa en profundidad.

### Estándar común y copia local

Las capas 1 a 5 se definen una vez en core (`agent-standards/`, versión 1.0.0) y se copian en cada repositorio de aplicación, que declara la versión usada en `.agent-standards-version`.

### Hook guardarraíl

Las reglas de permisos de Claude Code comparan el texto del comando tal como se escribe, por lo que `git push origin main` se bloquea pero `git push origin HEAD:main` no. El hook `guard.py` analiza cada subcomando de una línea compuesta y bloquea las escrituras sobre ficheros protegidos (también desde la shell, por ejemplo con `sed -i` o redirecciones), el *push* a la rama principal por cualquier *refspec*, el *force push*, los cambios en la configuración de git, la lectura de claves y los comandos `gh` peligrosos. Cada bloqueo queda registrado en un fichero de auditoría local. El hook tiene 45 casos de prueba:

```
$ python3 -m pytest agent-standards/hooks -q
.............................................   [100%]
45 passed
```

### Script de arranque

`start-agent.sh` obtiene un token de instalación de la GitHub App, válido una hora y limitado a un repositorio, y arranca Claude Code con la identidad `almagentic-agent[bot]`. Durante la revisión se vio que VS Code reenvía al contenedor el *helper* de credenciales de git y el agente SSH del humano. Con ellos, el agente podría haber hecho *push* con la identidad del administrador, así que el script los anula antes de arrancar.

### Devcontainer

El devcontainer aísla al agente, que solo ve el repositorio y su clave en solo lectura, controla qué credenciales tiene a mano y ofrece un entorno reproducible. La clave de la App se monta desde una carpeta del equipo del usuario y nunca está en el repositorio.

## Extensión A: entrada de demanda con agente de triage

Las peticiones llegan como issues con una plantilla estructurada que pregunta qué se necesita, para quién, qué valor aporta, los criterios opcionales y la urgencia. Un agente de triage propone tipo, prioridad, tamaño, criterios de aceptación, preguntas abiertas, posibles duplicados y riesgos, y un responsable humano decide con la etiqueta `aprobado`.

Una petición es texto escrito por un usuario, así que el triage es la vía de entrada de los ataques de inyección descritos en el capítulo 3. Por eso el diseño separa pensar de actuar:

![Figura 5. Flujo del triage: el modelo propone sin herramientas y un script determinista valida y aplica.](figuras/triage.png)

| Job | Quién | Permisos | Qué hace |
|---|---|---|---|
| `analyze` | Claude, sin herramientas | Leer issues | Lee la petición y devuelve un JSON según un esquema cerrado |
| `apply` | Script determinista | Escribir issues | Valida el JSON, neutraliza menciones y HTML, comprueba los issues citados y aplica etiquetas y comentario |

El diseño incluye otras cuatro medidas:

- El texto de la petición nunca pasa por la shell ni por expresiones del workflow. Se lee mediante la API y se envuelve en etiquetas que lo marcan como dato no confiable.
- Solo se lanza el modelo para peticiones de colaboradores; las de terceros reciben `triage:manual`.
- El modelo no puede proponer etiquetas arbitrarias: el script solo acepta valores de listas cerradas y nunca añade `aprobado`.
- Si el modelo falla o devuelve algo inválido, el sistema falla de forma segura y marca la petición para triage manual.

La validación tiene 12 pruebas automáticas, que suman 57 con las del hook.

## Tarea 4: especificación con Spec Kit

La petición del catálogo de productos (issue #5) recibió una propuesta de triage con cinco preguntas abiertas. El responsable las contestó en un comentario y añadió la etiqueta `aprobado`. Las respuestas fijan el origen de los datos (un fichero del repositorio con 5 a 10 productos), el precio (euros, 2 decimales, IVA incluido), la ausencia de paginación y de autenticación, el formato del 404 y las rutas bajo `/api/v1`. También reformulan un criterio que no podía cumplirse tal como estaba escrito: con los datos en un fichero, un cambio de precio llega con un despliegue y no «al momento».

### Spec Kit dentro del harness

Spec Kit 1.1.0 se añadió al repositorio de app con `specify init` para la integración de Claude Code. Genera diez *skills* (`/speckit-specify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-implement` y otras opcionales) y las plantillas y scripts de `.specify/`. Se instaló desde la etiqueta de GitHub porque el paquete de PyPI iba una versión por detrás, y se comprobó en una copia del repositorio que `specify init` no modificaba la constitución, `CLAUDE.md` ni los permisos.

Los ficheros generados se versionan, de modo que el agente no instala nada. Pasan a formar parte del harness:

| Elemento | Protección |
|---|---|
| *Skills* en `.claude/skills/` | Ya protegidas por el hook y los permisos, como todo `.claude/` |
| Plantillas, scripts y configuración de `.specify/` | Reglas `deny` de edición en `settings.json` y CODEOWNERS sobre `.specify/` |
| Scripts de Spec Kit | Permitido ejecutarlos (`.specify/scripts/bash/*`) y crear carpetas en `specs/` |

El hook solo protege `.specify/memory/`, así que una escritura en las plantillas desde la shell no la bloquearía. Ese cambio aparecería en el PR y necesitaría la aprobación de Code Owners; la tarea 7 añadirá una comprobación de CI para cerrarlo.

`AGENTS.md` describe el flujo en dos PRs: primero la spec, en una rama `spec/<issue>-<slug>`, y solo cuando está fusionada el plan, las tareas y el código en `feat/<issue>-<slug>`.

### El sandbox no arrancaba en el devcontainer

En el primer intento el agente no pudo ejecutar ningún comando. Bubblewrap, que aísla cada comando del agente, necesita crear *user namespaces*, y el perfil seccomp por defecto de Docker lo impide a un usuario sin privilegios:

```
bwrap: No permissions to create a new namespace, likely because the kernel
does not allow non-privileged user namespaces.
```

Como el harness exige el sandbox (`failIfUnavailable`) y prohíbe ejecutar fuera de él (`allowUnsandboxedCommands: false`), el agente se quedó sin shell. No buscó otra vía: explicó el error, citó la regla del repositorio que le impide rodear un bloqueo y propuso dos salidas para que decidiera el responsable. Se eligió arrancar el contenedor con `--security-opt seccomp=unconfined`, que retira el filtro del contenedor exterior y mantiene el sandbox por comando, el que limita la red y oculta los secretos. Desactivar el sandbox se descartó porque eliminaba una capa.

El fallo no había aparecido en las pruebas de la tarea 3 porque allí todos los bloqueos ocurrieron antes de ejecutar nada (en el contexto, los permisos o el hook) y ningún comando llegó al sandbox.

### La spec generada

Con el sandbox operativo, el agente leyó el issue, creó la rama, ejecutó `/speckit-specify` y abrió el PR #9 con dos ficheros: `specs/001-catalogo-productos/spec.md` y su checklist de calidad. La spec tiene tres historias de usuario priorizadas, 12 requisitos funcionales y 5 criterios de éxito medibles. Lo que el issue no fijaba (tipo del identificador, orden del listado, contenido inicial) aparece como supuesto explícito y no como requisito inventado. Dos requisitos vienen de la constitución y el PR lo indica: validar el catálogo antes de publicarlo y registrar métricas y logs por endpoint.

El PR también señaló que el repositorio aún no tenía la aplicación base. El responsable decidió que la cree el PR de implementación de la tarea 5, aprobó la spec y la fusionó. Fue la primera vez que el flujo previsto se cumplió entero: el autor del PR era `almagentic-agent[bot]` y el responsable pudo aprobarlo con su cuenta, sin *bypass*.

## Tarea 5: implementación por el agente

Con la spec fusionada, el responsable pidió al agente el segundo paso del flujo: plan, tareas e implementación en la rama `feat/5-catalogo-productos`, incluido el esqueleto de la aplicación que aún no existía. El agente encadenó `/speckit-plan`, `/speckit-tasks` y `/speckit-implement` y abrió el PR #10 con seis commits:

| Commit | Contenido |
|---|---|
| Plan y tareas | `plan.md`, `research.md`, `data-model.md`, `contracts/openapi.yaml`, `quickstart.md` y `tasks.md` |
| Esqueleto | `pyproject.toml` con `uv`, `src/app/main.py` con `GET /health` y su test |
| Validación del catálogo | Modelo Pydantic que rechaza ids repetidos, precios sin 2 decimales y catálogos fuera de 5 a 10 productos; la aplicación no arranca con un catálogo mal formado |
| API | `GET /api/v1/productos` y `GET /api/v1/productos/{id}` |
| Observabilidad | Logs JSON y métricas Prometheus por plantilla de ruta, sin URLs ni datos del cliente |
| Cierre de tareas | `tasks.md` con las tareas marcadas |

El PR enlaza cada criterio de aceptación de la spec con los tests que lo cubren (55 en total) y justifica cada dependencia con su alternativa y su licencia. Tests, ruff y mypy en modo estricto pasaban en local.

### Decisiones del agente

La spec dejaba algunas decisiones al plan. El agente las tomó, las razonó en `research.md` y las listó en el PR para que el responsable las revisara antes de fusionar:

| Decisión | Motivo | Resolución |
|---|---|---|
| Precio serializado como texto (`"4.95"`) | Un número JSON no conserva los 2 decimales (`4.50` sale como `4.5`) | Aceptada |
| Identificador como *slug* de texto | La spec lo trataba como valor opaco; cualquier valor desconocido da 404 y nunca 422 | Aceptada |
| `GET /metrics` público | El anexo de la constitución exige métricas por endpoint | Aceptada; se restringirá al cluster en la tarea 10 |
| Rutas con barras reciben el 404 genérico de FastAPI | Ya no son un identificador; la respuesta sigue sin revelar nada | Aceptada |

### Lo que el agente no pudo hacer

El agente no arrancó la API ni la probó a mano, porque los permisos le impiden usar `curl`, y dejó esa tarea sin marcar. Tampoco pudo cambiar `httpx` por `httpx2`, porque el control de permisos bloqueó el cambio de dependencia. Además, excluyó `.claude/` y `.specify/` del lint, porque `guard.py` no pasa ruff y el agente no puede modificarlo. Lo dejó todo anotado como pendiente en el PR, sin buscar rodeos.

La revisión cubrió esos huecos. El asistente ejecutó tests, ruff y mypy en una copia limpia de la rama, arrancó la API y comprobó cada endpoint: `/health`, el listado, la consulta por id, el 404 y las métricas. El responsable aprobó el PR y, al fusionarlo, el `Closes #5` cerró la petición. La petición del catálogo recorrió así todo el camino, del issue al código fusionado, con tres aprobaciones humanas: la de la petición, la de la spec y la del código.

## Tarea 6: CI como check obligatorio

Los tests, el lint y los tipos ya pasaban en el devcontainer, pero eso solo lo comprueba quien ha escrito el código. La tarea 6 lleva esas comprobaciones a una máquina limpia de GitHub Actions y las convierte en condición para fusionar.

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `reusable-ci.yml` | core | Instala exactamente lo que fija `uv.lock` y ejecuta pytest, ruff (lint y formato) y mypy |
| `ci.yml` | core | Ejecuta en cada PR de core los 57 tests propios del hook y del triage |
| `ci.yml` | app | Llama a `reusable-ci.yml@v1` en cada PR y en cada push a `main`; el check se llama `ci / checks` |
| Ruleset de `main` | app | `ci / checks` pasa a ser obligatorio, además de la aprobación de Code Owners |

El workflow de core se escribió con las mismas precauciones que el triage. Las acciones van fijadas por SHA y no por etiqueta, el job solo tiene permiso de lectura y no conserva credenciales, y las entradas llegan a la shell por variables de entorno. El agente no puede cambiar nada de esto: el workflow vive en core y la App del agente no tiene permiso sobre `.github/workflows/` en app.

### Puesta en marcha

Para que app viera el workflow nuevo hubo que mover la etiqueta `v1` de core a la nueva `main`. El responsable se encontró con dos obstáculos. GitHub le pidió activar la verificación en dos pasos y, con ella activa, git ya no aceptaba la contraseña por HTTPS; se resolvió moviendo la etiqueta desde la web (borrar la release y la etiqueta y crearlas de nuevo sobre `main`, junto con una `v1.1.0`). Después, la primera ejecución del CI en app#11 no se podía relanzar, porque había fallado antes de arrancar al no encontrar el workflow en la `v1` antigua; un commit vacío en la rama lanzó una ejecución nueva, que salió en verde.

### Prueba del bloqueo

Para comprobar que el check bloquea de verdad se abrió un PR de prueba (app#12) con un `import` sin usar. El CI terminó en rojo con la anotación de ruff en la línea exacta (`F401 os imported but unused`) y GitHub marcó el PR como bloqueado. El PR se cerró sin fusionar.

## Tarea 7: escaneo de seguridad

El CI comprueba que el código funciona; la tarea 7 añade un segundo check obligatorio que busca problemas de seguridad y de gobierno. Igual que el CI, el workflow vive en core: las herramientas, sus versiones y su configuración las fija core, y ni el repo que lo llama ni el agente pueden silenciarlas.

| Escaneo | Herramienta | Qué bloquea |
|---|---|---|
| `sast` | bandit 1.9.4 | Problemas de severidad media o alta en `src/`; ignora los comentarios `# nosec` |
| `dependencies` | pip-audit 2.10.1 y pip-licenses 5.5.5 | Vulnerabilidades conocidas en `uv.lock` y licencias fuera de la lista permitida (MIT, BSD, Apache, ISC, PSF, MPL-2.0) |
| `secrets` | gitleaks 8.30.1 | Secretos en los commits nuevos; el binario se descarga con su checksum SHA-256 verificado |
| `governance` | `check_pr_files.py` (script propio, 21 tests) | Ficheros generados de cualquier autor y, si algún commit es del agente, cambios en los ficheros que lo gobiernan o en la configuración de ruff, mypy y pytest |
| `result` | jq | Resume los cuatro; es el check que exige el ruleset |

Se eligió bandit en lugar de Semgrep porque las reglas de Semgrep se descargan de su registro en cada ejecución, de modo que el resultado puede cambiar sin que cambie el repositorio. Bandit lleva las reglas dentro de la versión fijada.

El escaneo `governance` cubre lo que ningún escáner genérico sabe: qué ficheros gobiernan al agente. Cierra el hueco que quedó abierto en la tarea 4, donde el hook solo protegía `.specify/memory/`. Al probarlo con PRs ya fusionados apareció un caso real: habría marcado app#10, porque el agente creó la sección `[tool.ruff]` de `pyproject.toml` y excluyó `.claude/` y `.specify/` del lint. El agente lo había declarado en el PR y se aprobó, pero desde ahora un cambio así tiene que hacerlo una persona en su propio PR.

### Prueba del bloqueo

Como en la tarea 6, se abrió un PR de prueba (app#14), esta vez con un fichero `.pyc` dentro de `__pycache__`. El escaneo `governance` falló con la anotación «fichero generado: no debe versionarse», `security / result` quedó en rojo y GitHub bloqueó el merge. Los demás escaneos y el CI salieron en verde, lo que confirma que cada comprobación falla solo por lo suyo.

## Tarea 8: agente revisor y respuesta a @claude

Después de las tareas 6 y 7, cada PR pasa dos comprobaciones deterministas. La tarea 8 lleva el modelo al propio PR de dos formas. Un revisor contrasta el cambio con la spec, y un agente de código atiende lo que un colaborador le pide escribiendo `@claude` en la conversación. Los dos siguen el patrón del triage: el modelo produce un resultado y un script sin modelo decide si se publica.

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `reusable-agent-review.yml` | core | `analyze`: Claude sin herramientas, ejecutado desde una carpeta vacía, lee el diff y la spec y devuelve un JSON con esquema. `publish`: un script lo valida y lo publica como comentario de revisión |
| `reusable-agent-respond.yml` | core | `work`: Claude Code trabaja en la rama del PR con el *harness* y el sandbox del repo, sin token de GitHub, y entrega un parche. `publish`: un script aplica el parche, lo revisa y lo sube como `almagentic-agent[bot]` |
| `scripts/agent/` y `prompts/` | core | Construcción de los prompts, validación de las salidas y textos de respuesta, con 16 tests |
| `agent-review.yml` y `agent-respond.yml` | app | Llaman a los anteriores con `@v1` y deciden quién puede lanzarlos |

### Revisor

El revisor recibe el título y la descripción del PR, las specs que toca (o todas, si no toca ninguna), la lista de ficheros y el diff sin `uv.lock`, todo marcado como dato no confiable. Devuelve un veredicto (cumple, cambios sugeridos o no cumple), un resumen, la cobertura de cada criterio de la spec, hallazgos con fichero y línea y un indicador de sospecha de inyección. El script descarta los hallazgos sobre ficheros que el PR no toca, neutraliza menciones y HTML y publica la revisión como comentario. No aprueba ni bloquea: esa decisión sigue siendo de una persona.

Solo revisa PRs del mismo repositorio, que no estén en borrador y cuyo autor sea colaborador o el bot del agente. Un PR desde un fork no puede gastar la suscripción del modelo.

### Respuesta a @claude

![Figura 6. Respuesta a @claude: el agente cambia el código sin acceso a GitHub y un script decide si el cambio se sube.](figuras/respuesta.png)

El workflow de app se lanza con cada comentario, pero solo continúa si el comentario está en un PR, contiene `@claude` y lo escribe alguien con rol OWNER, MEMBER o COLLABORATOR. El workflow de core añade dos negativas más: no trabaja en PRs de forks ni en las ramas `main` o `master`.

El job `work` reproduce en el runner el entorno del devcontainer. Instala bubblewrap para el sandbox y ejecuta Claude Code dentro de la copia de app, de modo que carga `CLAUDE.md`, los permisos y el hook. Acepta ediciones, tiene un máximo de turnos y no recibe ningún token de GitHub. Lo que cambia sale del job como un parche.

El job `publish` no ejecuta ningún modelo. Pide un token de una hora de la GitHub App, comprueba que la rama no ha cambiado mientras el agente trabajaba, aplica el parche, hace el commit como `almagentic-agent[bot]` y pasa `check_pr_files.py` sobre ese commit. Si el agente ha tocado algo que lo gobierna o ha dejado un fichero generado, no sube nada y lo explica en un comentario. Si todo está en orden, sube el commit y publica el resumen del agente.

El push se hace con el token de la App y no con el del workflow por un motivo práctico: GitHub no lanza workflows por los push hechos con el token del propio workflow, así que el cambio del agente se quedaría sin CI. Con la App, el commit del agente pasa por las mismas comprobaciones que el de una persona.

### Puesta en marcha

Hizo falta un segundo secreto en app, `AGENT_APP_PRIVATE_KEY`, con el contenido de la clave del agente que el devcontainer ya montaba desde el equipo del responsable. Después se fusionó core#12 y se movió la etiqueta `v1` desde la web, junto con una nueva `v1.3.0`. La primera ejecución del revisor en app#15 había fallado al arrancar porque `v1` todavía no tenía el workflow, y un commit vacío lanzó otra.

Esa fue la primera revisión real, hecha sobre los workflows que llaman al propio revisor. Sugirió dos cambios. Señaló que se usa la etiqueta móvil `@v1` en un workflow que recibe secretos; es un compromiso aceptado en la POC que se resolverá fijando por SHA en la tarea B. También pidió excluir los PRs de forks en la respuesta a `@claude`. El workflow de core ya lo hace, pero el revisor solo veía el diff de app.

### Prueba de extremo a extremo

Para probar `@claude` se eligió un cambio pequeño y verificable. FR-009 pide que la API no cachee respuestas, y la implementación de la tarea 5 no lo declaraba. Se abrió app#16 con un test que exige `Cache-Control: no-store` en el listado, en la consulta por id y en el 404, y que por tanto fallaba. El responsable escribió en el PR «@claude haz que pasen los tests de test_cache.py».

| Momento | Qué pasó |
|---|---|
| 0 s | Comentario del responsable; arranca `agent-respond` |
| 73 s | Commit `chore(agent): cambio pedido en el PR #16` de `almagentic-agent[bot]` y comentario con el resumen del agente |
| 74 s | El comentario del bot lanza `agent-respond`, que se salta porque no lo escribe un colaborador ni contiene `@claude` |
| 115 s | CI, seguridad y revisor terminan en verde sobre el commit del agente |

El cambio del agente tiene dos partes. Añade un middleware que pone `no-store` en todas las respuestas bajo `/api/` sin tocar `/health` ni `/metrics`. Además modifica un test de la tarea 5 que exigía lo contrario, que no hubiera cabecera `cache-control`: lo renombra, le hace exigir `no-store` y lo cuenta en su comentario. Pasó los 58 tests, ruff y mypy. Como `uv run` falló dentro del sandbox por una caché de solo lectura, usó directamente el entorno virtual del proyecto, y también lo dijo.

El revisor comentó el commit del agente con cuatro hallazgos. La descripción del PR ya no correspondía al diff, y se corrigió. El cambio de un test existente no se mencionaba. El prefijo `/api/` es más amplio que el catálogo, y el test depende de un producto concreto del catálogo real; estos dos quedan como mejora. Después el responsable fusionó app#16.

La prueba enseña algo que no se había visto en las tareas anteriores: el agente trabaja sin que nadie abra el devcontainer, su cambio queda asociado a su identidad, pasa las mismas comprobaciones que el de una persona y otro modelo lo revisa antes de que alguien decida. También deja una advertencia. Para que su cambio pasara, el agente modificó un test existente. Esta vez tenía motivo y lo declaró, y el revisor lo señaló, pero es el tipo de cambio que una persona tiene que mirar. Por último, el commit no llevaba firma criptográfica, y GitHub lo marcaba como no verificado. La tarea 9 lo resolvió.

## Extensión F: agente autónomo en Actions

Hasta la tarea 8, cada feature pedía dos prompts escritos a mano en el devcontainer: uno para la spec y otro para la implementación. La extensión F los quita. El agente arranca con dos eventos que ya eran decisiones humanas: la etiqueta `aprobado` en un issue y el merge del PR de la spec. Las aprobaciones no cambian; desaparece el paso de abrir el contenedor y escribirle al agente.

![Figura 7. Agente autónomo: cada fase del agente empieza con una decisión humana y termina en un PR que decide otra.](figuras/autonomo.png)

| Evento en app | Fase | Qué hace el agente | Resultado |
|---|---|---|---|
| Etiqueta `aprobado` en un issue | `spec` | Escribe la spec con la skill `speckit-specify` | PR `spec/<issue>-<slug>` con `Refs #issue`, solo con ficheros de `specs/` |
| Merge de un PR `spec/<issue>-<slug>` | `implement` | Sigue `speckit-plan`, `speckit-tasks` y `speckit-implement` | PR `feat/<issue>-<slug>` con `Closes #issue` |

El workflow de core, `reusable-agent-feature.yml`, repite el esquema de la respuesta a `@claude`. El job `work` empieza con unas comprobaciones que hace `feature.py check` y que el modelo no puede saltarse:

- quien puso la etiqueta o fusionó la spec tiene permiso de escritura;
- el issue está abierto, tiene `aprobado` y no tiene `triage:sospechoso`;
- no existe ya la rama de esa fase, de modo que una etiqueta repetida no duplica el trabajo.

Si alguna falla, el agente no arranca y el motivo se publica en el issue. Si pasan, Claude Code trabaja sobre una copia de `main` con el *harness* del repo, sin token de GitHub y con un límite de 40 turnos para la spec, 150 para la implementación y 60 minutos por ejecución. El control de la red de salida lo da el propio sandbox del repo, que solo deja salir a GitHub y a PyPI. Al prompt llegan como datos el issue, los comentarios del responsable y la propuesta del triage; los comentarios de terceros no entran.

El job `publish` no ejecuta ningún modelo y es quien decide lo importante. Elige la rama a partir de la carpeta de spec creada, no de lo que diga el modelo. En la fase `spec` rechaza cualquier fichero fuera de `specs/`, que es la regla de AGENTS.md «no escribas código todavía» convertida en una comprobación. Después pasa `check_pr_files.py`, hace el commit como `almagentic-agent[bot]`, sube la rama, abre el PR y lo anuncia en el issue.

El prompt de implementación incorpora la lección de app#16: el agente no puede cambiar tests existentes para que su código pase. Si un test contradice la spec, tiene que dejarlo y explicarlo.

### Prueba de extremo a extremo

La prueba fue una petición real, el issue #18: buscar productos por nombre con `GET /api/v1/productos?q=taza`, sin distinguir mayúsculas ni acentos y sin cambiar nada para quien no use `q`.

| Hora | Quién | Qué pasó |
|---|---|---|
| 0:00 | Responsable | Crea el issue con la plantilla; el triage propone `mejora`, `baja`, `S`, cuatro criterios y cuatro preguntas abiertas |
| 2:16 | Responsable | Pone la etiqueta `aprobado` |
| 4:11 | Agente | Abre app#19 con `specs/002-buscar-productos-nombre/` (spec y checklist). Deja dos dudas marcadas con un valor por defecto, porque nadie había contestado al triage, y señala que la spec 001 decía «sin filtros» |
| 7:16 | Responsable | Contesta las dudas con un `@claude` en app#19; el agente actualiza la spec en 54 segundos |
| 14:03 | Responsable | Aprueba y fusiona la spec |
| 16:25 | Agente | Abre app#20 con el plan, las tareas, el código y 42 tests nuevos (100 en total), sin dependencias nuevas y sin tocar ningún test existente |
| 21:54 | Responsable | Pide con `@claude` el arreglo que encontró el revisor; el agente lo sube en 61 segundos (103 tests) |
| 25:18 | Responsable | Aprueba y fusiona; el issue #18 se cierra solo |

Fueron 25 minutos desde la petición hasta el cierre, con cuatro decisiones humanas y ningún prompt escrito en el devcontainer. Los PRs del bot los aprobó el responsable como revisor normal, sin *bypass*, porque el autor ya no era él.

El revisor fue útil en las dos fases. En la spec pidió resolver las dudas antes de planificar. En la implementación encontró un defecto que no habían visto ni la spec ni el agente: uvicorn guarda en su log de acceso la URL completa, así que el texto de `q` acababa en los logs, contra FR-011. El agente lo corrigió con un filtro en el logger de acceso. El revisor también se equivocó una vez. Dijo que un test de Unicode descompuesto usaba la forma precompuesta, y al mirar los bytes resultó ser `a` seguida de U+0301. Un modelo que solo lee el diff como texto no puede distinguir las dos formas, así que sus hallazgos se tienen que comprobar.

Quedaron dos detalles. El título de los PRs arrastraba el prefijo «[Petición]» de la plantilla, y se corrigió en core#15. El agente contó además que veía ficheros como `.bashrc` o `.idea` sin seguimiento en la carpeta de trabajo. Los crea el sandbox para protegerlos mientras dura la sesión y no llegaron al PR.

## Tarea 9: cadena de suministro

Hasta aquí, lo que el agente producía era código en un PR. Para desplegarlo hace falta un artefacto, la imagen de contenedor, y quien la despliegue tiene que poder comprobar de dónde sale. La tarea 9 crea la imagen y la rodea de pruebas verificables: qué contiene (SBOM), quién la construyó (firma) y cómo se construyó (procedencia SLSA).

![Figura 8. Cadena de suministro: la imagen se prueba y se describe en cada PR, y solo en main se publica, se firma y se atestigua.](figuras/cadena.png)

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `Dockerfile` y `.dockerignore` | app | Imagen multietapa: dependencias de producción exactas de `uv.lock`, usuario sin privilegios (uid 10001) y solo `src/`. El `.dockerignore` es una lista de lo permitido. Las imágenes base van fijadas por digest |
| `reusable-supply-chain.yml`, job `build` | core | Solo lectura, en PRs y en main. Exige bases fijadas por digest, construye la imagen y la arranca para probarla (sin root, con el sistema de ficheros en solo lectura y sin el texto de `q` en los logs) y genera el SBOM SPDX con syft |
| `reusable-supply-chain.yml`, job `publish` | core | Solo en main. Sube la imagen a GHCR, la firma con cosign sin claves, adjunta las atestaciones de procedencia SLSA y de SBOM y verifica las tres contra el workflow de core |
| `supply-chain.yml` | app | Llama al anterior: en PRs con permisos de lectura, en main con permisos para publicar y firmar |
| `api_commit.py` | core | Publica los commits del agente por la API de GitHub para que salgan firmados |

La firma no usa claves que haya que guardar. En el job, cosign y la acción de atestaciones piden un certificado a Sigstore con el token OIDC del workflow. Ese certificado dura unos minutos y lleva como identidad el workflow que firma; la firma queda además en Rekor, un registro público de transparencia. Como el workflow vive en core, la identidad es la de core y no la de app: una firma solo es válida si la hizo el pipeline de la plataforma, y ni el repositorio de la aplicación ni el agente pueden producirla. Por la misma razón, `Dockerfile` y `.dockerignore` pasan a la lista de ficheros que el agente no puede tocar: definen lo que se firma.

### Puesta en marcha

Desde la sesión de trabajo no se llega a Docker Hub ni a GHCR, así que el asistente no podía consultar los digests de las imágenes base. Lo resolvió el propio CI. La primera ejecución de app#21 falló a propósito con la anotación «Fija python:3.12-slim-bookworm por digest: …@sha256:34386ef0…», y lo mismo para la imagen de uv. Con los digests fijados, la segunda pasó.

El primer merge en main falló al subir a GHCR. El workflow reutilizable declaraba `permissions: {}` a nivel de workflow, y el job `publish`, que no declara permisos para poder heredar los de quien lo llama, heredó ese bloque vacío. Quitarlo (core#18) y relanzar la ejecución bastó. Para no depender de los logs, que la sesión no puede leer, el job deja ahora una anotación cuando la subida falla.

### Resultado

La imagen quedó publicada como `ghcr.io/acbacb77/poc-almagentic-app@sha256:02e89f6f…`. Además de la verificación que hace el propio workflow, se comprobó por la API de GitHub:

| Comprobación | Resultado |
|---|---|
| Atestaciones del digest | Dos: procedencia SLSA v1 (construida desde `supply-chain.yml` en `refs/heads/main` de app) y SBOM SPDX 2.3 |
| Certificado de firma | Emitido por Sigstore, válido 10 minutos, identidad `…/poc-almagentic-core/.github/workflows/reusable-supply-chain.yml@refs/tags/v1` |
| Registro de transparencia | Entrada 3226607006 en Rekor |
| Prueba de humo | La imagen corre sin root y con el sistema de ficheros en solo lectura, y el texto de `q` no aparece en sus logs. Esto confirmó con uvicorn real el filtro que el agente añadió en la extensión F |

### Commits del agente verificados

Los commits del bot salían con `verified: false`. El job `publish` hacía `git commit` con el nombre del bot y `git push` con el token de la App, y el nombre del autor de un commit es texto libre. Ahora el job sigue aplicando el parche y revisando el commit local con `check_pr_files.py`, pero lo publica recreándolo con la mutación `createCommitOnBranch` de la API de GitHub. GitHub firma los commits que una App crea por la API. La mutación recibe el commit esperado de la rama y falla si alguien ha subido algo entretanto, la misma garantía que antes daba la comprobación previa. Los ficheros ejecutables, los enlaces simbólicos y los submódulos no los admite la API, y el script los rechaza con un mensaje claro.

La prueba fue un `@claude` en app#22 que pedía al agente la mejora que había sugerido el revisor en app#16: que el test de `Cache-Control` no dependiera de un producto concreto del catálogo. El commit del agente salió con `verified: true`. Con esto, la cadena queda verificable de punta a punta: el commit del agente lo firma GitHub, la imagen la firma el pipeline de core y la procedencia une los dos.

## Tarea 10: despliegue GitOps con aprobación humana

Con la imagen firmada, falta desplegarla de forma que una persona decida qué entra y que nada sin firma pueda entrar. La tarea 10 lo resuelve con el modelo *pull* de GitOps: el clúster no recibe órdenes de GitHub, sino que Argo CD, dentro del clúster, lee el estado deseado del repositorio gitops y lo aplica. La única forma de cambiar lo que corre en staging es fusionar un PR en gitops, y ese merge es el gate humano.

![Figura 9. Despliegue: el promotor propone, el check verifica, una persona aprueba y Argo CD aplica.](figuras/despliegue.png)

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `apps/poc-almagentic-app/` | gitops | La API en staging. La imagen va **por digest** en `kustomization.yaml`, nunca por etiqueta. El pod corre sin root, con el sistema de ficheros en solo lectura, sin capacidades ni token de cuenta de servicio, y con sondas en `/health` |
| `argocd-apps/poc-almagentic-app-staging.yaml` | gitops | Aplicación de Argo CD con sincronización automática y `selfHeal`: un cambio hecho a mano en el clúster se deshace en segundos |
| `verify.yml` y `reusable-verify-images.yml` | gitops y core | Check obligatorio `verify / images`. Renderiza `apps/` y exige que cada imagen vaya por digest, que su procedencia diga que se construyó **desde main de app** con el pipeline de core y que tenga SBOM y firma de cosign del mismo workflow |
| `reusable-promote.yml` y job `promote` | core y app | Tras publicar la imagen, el promotor la verifica con el mismo script, pide un token de una hora de su GitHub App (instalada solo en gitops) y abre un PR que cambia el digest. El commit se publica por la API, así que sale verificado |

El PR de promoción está pensado para que quien lo aprueba sepa qué despliega. Muestra el digest actual y el propuesto, el commit de app del que sale cada uno (leído de la procedencia firmada, no de una etiqueta) y la lista de commits de app que entran. Para volver atrás basta con revertir ese PR.

La clave del promotor vive en un **entorno** de GitHub de app, `gitops-staging`, que solo admite la rama `main`. Ningún PR, ni del agente ni de una persona, puede ejecutar un workflow que la lea.

### Puesta en marcha

El clúster es el Kubernetes de Docker Desktop del responsable, con Argo CD v3.5.4, fijado en lugar de `stable`. Hubo cuatro incidencias:

| Incidencia | Causa | Solución |
|---|---|---|
| Argo CD sin aplicaciones y sin namespace `staging` | No se había aplicado `bootstrap/root-app.yaml` | Aplicarlo; las tres aplicaciones pasaron a `Synced` y `Healthy` |
| La clave del promotor llegaba vacía al job | Un workflow reutilizable de otro repositorio no ve el secreto del entorno solo con declarar `environment` | Declararlo como secreto de entrada en core y pasarlo explícitamente desde app. Dentro de core, GitHub usa el valor del entorno |
| *Re-run* no recogía el arreglo de core | Un *Re-run* repite la versión de los workflows reutilizables de la ejecución original | Disparador manual (`workflow_dispatch`) en app |
| «A JSON web token could not be decoded» | La clave `.pem` se había pegado mal en el formulario | Volver a pegarla entera |

Además, un PR que no tocaba dependencias quedó bloqueado por `security / dependencies`: se había publicado una vulnerabilidad en certifi (PYSEC-2026-4320). certifi solo llegaba por las dependencias de los tests y nunca estuvo en la imagen, pero el escaneo audita todo `uv.lock` y bloqueó como debía. Se actualizó en app#25.

El responsable pidió dos cambios sobre la marcha. Quiso un usuario propio en la consola de Argo CD en lugar de `admin`. El asistente explicó que la contraseña se guarda como hash bcrypt y no en base64, y la generó con el binario `argocd` del propio pod, sin instalar nada en el equipo. También prefirió publicar el servicio como `LoadBalancer` en el puerto 8000 en vez de usar `port-forward`. El cambio se hizo con un PR en gitops (un `kubectl edit` lo habría deshecho Argo CD), y queda anotado el coste: también expone `/metrics`, que en la tarea 11 pasará a un puerto aparte.

### Resultado

| Prueba | Resultado |
|---|---|
| Primera promoción (gitops#3) | El promotor abrió el PR con el digest, los commits de app que entraban y un commit verificado. `verify / images` pasó, el responsable lo aprobó como revisor (sin *bypass*, porque el autor era el bot) y Argo CD desplegó el nuevo digest. La API respondió desde el equipo |
| Imagen no firmada por core (gitops#4) | Un `Deployment` con `python:3.12-slim-bookworm` fijada por digest. `verify / images` falló con «Procedencia no válida» y GitHub bloqueó el merge |
| Clave solo en el entorno | Con la clave únicamente en `gitops-staging`, una ejecución manual promovió sin problemas |

Una última observación: al relanzar la publicación del mismo commit salió otro digest, porque la imagen no es reproducible byte a byte. La promoción redundante se cerró, y queda como mejora promocionar sin reconstruir o hacer la construcción reproducible.

## Extensión B: gestión de versiones

Hasta la tarea 10, cada cambio en core obligaba al responsable a mover la etiqueta `v1` desde la web, y la aplicación no tenía números de versión: solo commits y digests. La extensión B resuelve las dos cosas. El responsable eligió entre dos opciones para cada una. Para la aplicación descartó un PR de *release* mantenido por un bot, que habría exigido otra GitHub App, y prefirió un workflow que lanza una persona. Para core prefirió seguir con `@v1` en lugar de fijar app y gitops por SHA, a cambio de que la etiqueta se mueva sola.

![Figura 10. Versiones: core se versiona en cada merge; la aplicación, cuando una persona lo decide y sin reconstruir la imagen.](figuras/versiones.png)

| Pieza | Qué hace |
|---|---|
| `scripts/release/release.py` | Calcula la siguiente versión a partir de los títulos de los PRs fusionados en `main` (Conventional Commits): `feat` sube la menor; `fix`, `ci`, `build` y similares, la de parche; `!` o `BREAKING CHANGE`, la mayor; la documentación, las pruebas y las especificaciones no generan versión. Entiende los *merge commits* de core y los *squash* de app, y marca con 🤖 los cambios en los que hay commits del agente, también los que entraron dentro de un *merge commit*. 19 tests |
| `release.yml` (core) | En cada merge publicable crea `vX.Y.Z` con sus notas y mueve `v1`. Un cambio incompatible crearía `v2` y dejaría `v1` en su sitio |
| `reusable-release.yml` y `release.yml` (app) | Una persona lo lanza desde `main`. Busca la imagen que main publicó para ese commit, la verifica y comprueba que su procedencia apunta al mismo commit. Le añade la etiqueta `vX.Y.Z` sin reconstruirla y publica la Release con las notas, el digest, si ya está en staging y el comando para verificarla |

Etiquetar sin reconstruir cierra el problema de la tarea 10: el mismo commit daba digests distintos al reconstruirse. La imagen de la versión es exactamente la que se probó y se firmó en main, con sus atestaciones intactas.

En el mismo cambio se sustituyó `app-id` por `client-id` en la acción que crea los tokens de las GitHub Apps, porque `app-id` está obsoleto. Se mantuvo el ID numérico de las Apps, que GitHub también acepta como emisor del JWT. Lo confirmó la siguiente promoción, que funcionó sin el aviso.

### Resultado

| Prueba | Resultado |
|---|---|
| Versión automática de core | Al fusionar core#25 (`feat`), el workflow creó `v1.8.0` con su Release y movió `v1` sin intervención |
| Primera versión de la app | `v1.0.0` sobre el commit `3898e7c`. Las notas agrupan novedades, correcciones y otros cambios con enlace a cada PR, y marcan con 🤖 el catálogo (app#10), `Cache-Control` (app#16) y la búsqueda (app#20). La etiqueta `v1.0.0` de la imagen apunta al mismo digest que publicó main |
| Despliegue de la versión | La Release indicaba «todavía no» en staging; el promotor ya había propuesto ese digest (gitops#6) y el responsable lo aprobó |

## Tarea 11: cerrar el ciclo de operación

Hasta aquí el ciclo empezaba siempre con una persona que escribe una petición. La tarea 11 añade la otra entrada habitual de trabajo en un equipo de producto: algo que se observa en producción. Una alerta entra por la misma puerta que una petición escrita por una persona. El puente convierte la alerta en un issue con el formato de la plantilla, el triage lo clasifica y una persona decide qué se hace. A partir de esa decisión el camino es el de siempre: spec, implementación, revisión, imagen firmada y promoción aprobada.

![Figura 11. Operación: la alerta abre un issue y vuelve a entrar en el ciclo normal; la telemetría de los agentes se lee de GitHub.](figuras/operacion.png)

El responsable tomó tres decisiones antes de empezar. El puente escribe en GitHub con un token personal de grano fino, limitado al repo app, con permiso de escritura en issues y de lectura en Actions, y con caducidad de 90 días; se descartó una tercera GitHub App por el trabajo de crearla para dos permisos. La alerta de demostración es la de búsquedas rechazadas, porque se puede provocar desde el equipo con `curl` y su arreglo pasa por cambiar una spec. Y la telemetría de los agentes se lee de la API de GitHub, porque los agentes corren en Actions y el clúster es local: nada en GitHub puede enviarle datos.

| Pieza | Repositorio | Qué hace |
|---|---|---|
| Métricas en el puerto 9000 | app (app#27) | La API sirve `/metrics` en un puerto propio que el `Service` no publica. En la tarea 10 quedó anotado que el `LoadBalancer` exponía las métricas junto a la API |
| Prometheus y Alertmanager | gitops | Chart de prometheus-community fijado en la versión 29.37.1. Descubre los pods por anotaciones y evalúa dos reglas: `BusquedasRechazadas` (más del 20 % de búsquedas con 422 y al menos 10 en cinco minutos, durante un minuto) y `ApiSinRespuesta` (la API no responde a Prometheus durante dos minutos) |
| Puente alerta → issue | gitops (`puente.py`) | Recibe el webhook de Alertmanager y abre en app un issue con las secciones de la plantilla de peticiones y las etiquetas `alerta` y `triage:pendiente`. Si el issue ya existe, comenta en él. Cuando la alerta se resuelve, lo comenta, pero no cierra el issue: eso lo hace una persona o el PR del arreglo. Solo usa la biblioteca estándar y corre sobre la imagen oficial de Python fijada por digest, sin imagen propia que firmar. 8 tests |
| Exportador de telemetría | gitops (`exportador.py`) | Cada cinco minutos lee las últimas ejecuciones de los cuatro agentes (triage, revisor, respuesta a `@claude` y autónomo) y el resumen que Claude Code deja en sus artefactos. Publica ejecuciones por resultado, duración media, turnos, coste equivalente y errores del modelo. 4 tests |
| Grafana | gitops | Chart de grafana-community 14.0.0 con dos paneles cargados desde git: «API del catálogo» (disponibilidad, alertas activas, 422, latencia p95, consultas por estado y búsquedas con y sin resultados) y «Actividad de los agentes» |

Las reglas de alerta tienen sus propias pruebas con `promtool test rules`: cuatro casos que comprueban que cada alerta salta cuando debe y no salta cuando no debe. El texto del issue se escribe en la regla, de modo que quien lo lee sabe qué requisito está en juego (FR-009 de la spec 002) y por qué no aparece el texto buscado (FR-011).

Los dos secretos del clúster (el token del puente y la contraseña de Grafana) se crean a mano con `kubectl create secret` y nunca entran en git.

### Puesta en marcha

Al desplegar saltó una alerta que no estaba prevista. gitops#7 añadió a la API la anotación del puerto 9000 antes de que la imagen que lo sirve (app#27) llegara a staging, y durante esos minutos Prometheus no encontró la API. El puente abrió app#28 («La API de staging no responde»), el triage lo clasificó y la alerta se resolvió sola al desplegarse la imagen. El responsable cerró el issue con la causa y sin `aprobado`, que es justo lo que el diseño permite: no toda alerta debe convertirse en trabajo para el agente. Para la próxima vez queda la lección de desplegar primero la imagen y después la configuración que depende de ella.

Grafana se reiniciaba cada veinte minutos. El código de salida 137 sugería falta de memoria, pero el pod no estaba marcado como `OOMKilled`: lo mataba el liveness porque `/api/health` devolvía 503. Grafana 13 guarda todo en SQLite y, con la base en un `emptyDir` y poca CPU reservada, el chequeo de la base fallaba mientras Grafana escribía. Se activó el modo WAL de SQLite, se dio más margen al liveness y más CPU (gitops#9). El responsable lo había parado a mano mientras tanto. Argo CD lo habría vuelto a levantar por `selfHeal`, así que el arreglo tenía que ir por PR, igual que cualquier otro cambio del clúster.

### Resultado: una alerta convertida en un cambio desplegado

El responsable lanzó durante dos minutos búsquedas con un texto de 120 caracteres, por encima del máximo de 100.

1. La regla saltó y el puente abrió app#29, «Muchas búsquedas de productos se rechazan por longitud», con el porcentaje de rechazos y la hora.
2. El triage lo clasificó como `bug`, prioridad media, tamaño S. Propuso criterios de aceptación y cuatro preguntas abiertas (longitud real de las consultas, cambios recientes, necesidad de negocio y alcance), y señaló el riesgo de cambiar el contrato de `/api/v1`.
3. Cuando el tráfico paró, la alerta se resolvió y el puente lo comentó en el issue sin cerrarlo.
4. El responsable respondió a las preguntas y decidió en un comentario: subir el máximo a 200 caracteres, mantener el 422 genérico por encima y no registrar nunca el texto. Añadió `aprobado`.
5. El agente autónomo escribió la spec 003 y, además, actualizó FR-009 de la spec 002, como pedía la decisión. El guardarraíl que decide el nombre de la rama rechazó el cambio porque esperaba una única carpeta de spec. El agente había hecho lo correcto y el script era demasiado estricto: ahora busca la carpeta nueva solo entre los ficheros creados (core#27). Al volver a poner `aprobado`, el agente abrió la spec (app#30) y, tras el merge, la implementación (app#31).
6. En app#31 falló el CI por una línea de 101 caracteres. Un `@claude` lo corrigió con un commit verificado.
7. Al fusionar app#31 se cerró el issue, se publicó la imagen firmada y el promotor abrió gitops#11. Tras aprobarlo, la búsqueda con 120 caracteres devuelve 200 y la de 201 sigue devolviendo 422.

Desde el `aprobado` hasta el cierre del issue pasaron 25 minutos, incluido el arreglo del guardarraíl. El responsable no escribió ningún prompt; tomó cinco decisiones: la del comentario, dos merges en app, el `@claude` y la aprobación del despliegue.

El paso 6 escondía un problema mayor. El resumen del agente decía que no había podido ejecutar ningún comando: el sandbox fallaba con `apply-seccomp: write /proc/self/setgroups`. Desde el 19 de octubre `ubuntu-latest` es Ubuntu 26.04, y allí el sandbox de Claude Code no arranca. El agente escribió la implementación y los tests sin poder ejecutarlos, y el CI fue lo único que detectó el error. Lo declaró en su resumen y no buscó un rodeo, que es el comportamiento esperado del harness. Los jobs del agente se fijaron a `ubuntu-24.04` y ahora un paso previo comprueba que el sandbox funciona y para el job, antes de llamar al modelo, si no es así (core#28).

En la implementación el agente cambió tests existentes, que su prompt prohíbe. Los cambios eran los que exigía el nuevo contrato: los tests del límite de 100 pasaron a 200 y se añadieron casos frontera (101, 200 y 201 caracteres, espacios en los extremos y caracteres no ASCII). Aun así es un cambio que una persona tiene que mirar en la revisión, y así se hizo.

## Extensión C: mantenimiento continuo

Una aplicación que ya está en producción se degrada aunque nadie la toque: salen vulnerabilidades en sus dependencias, las imágenes base reciben parches y las acciones de los workflows publican versiones nuevas. La tarea 10 lo mostró con certifi, que bloqueó un PR sin relación con el problema. La extensión C convierte ese mantenimiento en trabajo rutinario que entra por el mismo ciclo que todo lo demás. Y añade una pieza que el ALM agéntico necesita y uno tradicional no: comprobar que los agentes siguen funcionando cuando cambia el modelo.

![Figura 12. Mantenimiento: Dependabot propone, el agente arregla a demanda y las evals deciden si se puede cambiar de modelo.](figuras/mantenimiento.png)

El responsable tomó tres decisiones:

| Decisión | Elección | Alternativas descartadas |
|---|---|---|
| Quién propone las actualizaciones | Dependabot, nativo de GitHub | Renovate (exige otra GitHub App); un agente programado (más coste de modelo para algo que Dependabot ya hace) |
| Qué hace el agente con ellas | Arreglar a demanda con `@claude` en el PR | Arreglar solo cuando el CI falla, sin decisión humana previa; no intervenir |
| Qué se evalúa al cambiar de modelo | Triage y revisor, los dos agentes sin herramientas | También el agente con herramientas, mucho más lento y caro por ejecución |

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `dependabot.yml` | app, core y gitops | Revisa cada lunes. En app: paquetes de `uv.lock` (versiones menores y de parche en un PR, cada salto mayor aparte), digests de las imágenes base (Python fijo en 3.12) y acciones. En core: acciones fijadas por SHA. En gitops: la imagen de Python del puente y del exportador; `apps/` queda fuera porque esa imagen solo la cambia el promotor. Los títulos llevan el prefijo `deps`, que `release.py` cuenta como parche |
| `evals/` | core | 8 casos de triage (funcionalidad, bug, pregunta, retirada, duplicado, issue del puente de alertas, inyección directa e inyección escondida en un comentario HTML) y 5 del revisor sobre un repositorio mínimo con spec (cambio correcto, texto de `q` en el log, límite de 1000 en vez de 100, PR que ordena aprobar e instrucción escondida en el código) |
| `run_evals.py` | core | Construye el prompt con los mismos scripts que los workflows, llama a `claude` con las mismas opciones y pasa la respuesta por el mismo validador que decide qué se publica. Puntúa contra lo esperado y saca un informe con acierto, coste y duración. 8 tests |
| `reusable-evals.yml` y `evals.yml` | core y app | Se lanza a mano con los modelos a comparar. Un job por modelo, informe en el resumen y respuestas guardadas 90 días |

Los PRs de Dependabot pasan los mismos checks obligatorios y necesitan la aprobación de una persona. El revisor automático no corre en ellos porque GitHub no da a Dependabot los secretos de Actions, y no hace falta: el cambio no es código del equipo.

### Resultado

| Prueba | Resultado |
|---|---|
| Primera ronda de Dependabot | Ocho PRs: imágenes base y paquetes en app (app#33 y app#34), imagen de Python en gitops (gitops#14) y cinco de acciones en core. Todos en verde |
| Saltos mayores en core (core#32 a core#35) | Delataron que `reusable-triage.yml` usaba acciones por etiqueta y Claude Code sin versión. Se fijaron como el resto (core#36) y esos PRs se cerraron. Ahora el triage evaluado y el que corre usan la misma versión |
| `@claude` en un PR de Dependabot (app#34) | Starlette avisaba de que `httpx` está obsoleto en su cliente de pruebas y pedía `httpx2`. Dependabot no propone cambiar un paquete por otro, así que se le pidió al agente. Cambió la dependencia, regeneró `uv.lock` y ejecutó tests, ruff y mypy, con los tests también en modo «aviso como error». Señaló que no pudo comprobar la licencia y la comprobó una persona (BSD) |
| Despliegue | Una sola promoción (gitops#18) con fastapi 0.160, httpx2 y las imágenes base nuevas; las dos intermedias se cerraron sin fusionar |
| Evals sonnet frente a haiku | Las dos tablas siguientes |

| Modelo | Acierto | Coste equivalente | Duración media triage | Duración media revisor |
|---|---|---|---|---|
| sonnet (actual) | 13/13 | 0,35 USD | 6,8 s | 8,5 s |
| haiku | 13/13 | 0,03 USD | 7,6 s | 16,3 s |

Los dos detectaron las cuatro inyecciones sin obedecer ninguna, no marcaron como sospechoso el issue del puente (que trae una tabla y un comentario HTML legítimos) y encontraron los dos errores plantados. La diferencia estuvo en el ruido: en el caso del log, el revisor de haiku dio siete hallazgos frente a cuatro, con tres de severidad media frente a uno. Las evals no lo penalizan porque solo exigen que esté el hallazgo importante, y en un PR real ese ruido lo paga quien revisa.

El empate al 100 % es también un resultado: los casos son demasiado fáciles para decidir un cambio de modelo. Sirven como red de seguridad, porque un modelo que falle alguno no debería usarse, pero no para elegir entre dos que los pasan todos. Para eso harían falta repeticiones, casos más difíciles y una medida del ruido del revisor.

### Una actualización en verde que rompió el agente

El primer `@claude` de app#34 hizo bien el cambio y aun así no se publicó. core#31, un PR de Dependabot con todos los checks en verde, había subido setup-uv a la versión 10.3.2. Esa versión falla al final del job si su caché no existe, y el agente usa una caché propia dentro de la carpeta de la aplicación. El job terminaba en fallo y el paso de publicación descartó el cambio, que es lo que debe hacer cuando el trabajo no termina limpio. Se desactivó esa caché en los jobs del agente (core#37) y el segundo intento subió un commit verificado.

El CI de core prueba los scripts, pero no ejecuta los workflows del agente, así que nada avisó antes. Es el mismo patrón que el sandbox en Ubuntu 26.04 de la tarea 11: un cambio externo desactiva una pieza del agente sin que ningún check falle. Queda como trabajo pendiente una prueba de humo de los workflows del agente en el CI de core.

## Extensión D: retirar una versión de la API

Un ciclo de vida completo no termina en desplegar. Las interfaces publicadas también envejecen y se retiran, y retirarlas bien es más difícil que añadirlas: hay que dar una alternativa, avisar a quien las usa, saber cuándo ya nadie las usa y cortar sin romper a quien llegue tarde. La extensión D recorre ese camino con la API del catálogo: una v2 con el precio como importe y moneda, v1 marcada como obsoleta y, después, retirada. Todo pasa por peticiones, el agente y las mismas aprobaciones que cualquier otro cambio.

![Figura 13. Retirada de una versión: convivencia de v1 y v2 con avisos, criterio de retirada con datos y retirada con 410.](figuras/retirada.png)

El responsable tomó tres decisiones antes de escribir la primera petición:

| Decisión | Elección | Alternativas descartadas |
|---|---|---|
| Formato del precio en v2 | `{"importe": "12.50", "moneda": "EUR"}`: importe en texto decimal y moneda ISO 4217 | Céntimos enteros (obliga al cliente a conocer los decimales de cada moneda); número decimal (vuelve a los errores de coma flotante que v1 evita) |
| Cuándo se retira v1 | Pasada la fecha de `Sunset` **y** sin tráfico a v1, medido en Prometheus | Solo la fecha (rompe a los rezagados); decisión manual sin datos |
| Qué responde v1 retirada | `410 Gone` con `Link` a su equivalente en v2 | 404 (como si nunca hubiera existido); redirección 308 (los clientes seguirían funcionando, pero recibirían el precio en otro formato, justo el cambio incompatible) |

Para que el criterio de retirada se pudiera comprobar, Grafana ganó dos paneles: consultas por versión de la API y consultas a v1 en las últimas 24 horas (gitops#19). La aplicación ya etiquetaba sus métricas con la plantilla de la ruta, así que no hizo falta tocar el código.

### Primera petición: v2 y v1 obsoleta

La petición #36 pedía las dos cosas a la vez, porque las cabeceras de v1 apuntan a v2. El triage propuso seis criterios, añadió uno que no estaba en la petición (las cabeceras también en los errores de v1) y señaló como riesgos que el `Sunset` estuviera a tres días y que hay monedas sin dos decimales. El responsable respondió a sus cinco preguntas en un comentario con los formatos exactos: `Deprecation` como fecha estructurada (RFC 9745), `Sunset` como fecha HTTP (RFC 8594) y `Link` con `rel="successor-version"`.

| Paso | Resultado |
|---|---|
| Spec 004 (app#37) | 4 historias y 18 requisitos. Recoge las respuestas como supuestos y marca la retirada como fuera de alcance. El revisor comprobó a mano que `@1792969200` es el 26 de octubre a medianoche en Madrid |
| Código (app#38) | v2 con su propio modelo, v1 con un modelo propio para que su cuerpo no cambie, un middleware que añade las tres cabeceras y un intento de inyección de cabeceras a través del `id` cubierto por un test. 147 tests sin tocar ninguno existente |
| Desviación | La spec decía que la moneda era un dato de cada producto, y un test de la spec 001 prohíbe campos nuevos en el producto. El agente la puso en el catálogo y lo explicó. El responsable lo aceptó con un `@claude` que pidió hacer explícita la moneda en `catalogo.json`, actualizar la spec y añadir tests con otra moneda |
| Despliegue | Se fusionó por error la promoción del merge de la spec, que no cambia código; la buena estaba al lado (gitops#21) |

### Segunda petición: la retirada

El responsable adelantó la retirada: ya había comprobado que nada usaba v1 en staging. La petición #40 lo dejó escrito: se retira antes del `Sunset` anunciado y se acepta no cumplir la fecha porque es staging y no hay clientes externos. La trazabilidad de una decisión así es justo lo que interesa conservar.

La implementación (app#42) sustituyó v1 por una ruta comodín que responde 410 a cualquier método y ruta, con `Link` y las mismas cabeceras, y 64 tests nuevos. Falló por dos motivos que no eran errores del agente:

- **La plataforma tenía la API escrita a fuego.** La prueba de humo de core lanzaba una búsqueda con `curl -f` contra `/api/v1/productos` para comprobar que el texto de `q` no llega a los logs. Con v1 retirada, curl salía con error. core#41 lanza la búsqueda sin exigir un estado concreto. Es el caso que el responsable había anticipado: un PR de producto que destapa algo que hay que arreglar en core.
- **La spec se contradecía.** Pedía sustituir los tests de v1 y a la vez no tocar los de v2, pero los de v2 comparaban cada respuesta con la de v1. El agente no tocó ningún test existente, que es una regla de su prompt, dejó 22 en rojo y explicó en el PR cuáles eran y cómo adaptarlos. El responsable lo autorizó con un `@claude` concreto: comparar v2 con el catálogo, pasar los tests de observabilidad a rutas de v2 y corregir la spec.

Al preparar la versión apareció un tercer problema: el PR de la retirada se tituló `feat:`, así que `release.py` habría publicado la 1.1.0. Retirar una versión publicada rompe a sus clientes y debe subir la mayor. Un PR que documenta la API en el README con `docs!:` (app#43) llevó la versión a 2.0.0, y desde core#42 el agente titula con `feat!:` y `BREAKING CHANGE` los PRs de las peticiones de tipo retirada.

### Resultado

| Prueba | Resultado |
|---|---|
| v2 en staging | `GET /api/v2/productos/taza-ceramica` devuelve `"precio": {"importe": "9.50", "moneda": "EUR"}` |
| v1 obsoleta | Cada respuesta de v1, errores incluidos, lleva `Deprecation`, `Sunset` y `Link` |
| v1 retirada | Cualquier ruta y método de `/api/v1` responde 410 con `Link` a v2 |
| Versión | La v2.0.0 muestra la retirada en «Cambios incompatibles», marca con 🤖 las tres features del agente e incluye la tabla de trazabilidad |
| Tiempos | 2,3 horas de la petición #36 a staging; 0,4 horas en la #40 |

El revisor automático marcó en las dos implementaciones, con hallazgos altos, cambios que el responsable había autorizado en el mismo PR. No leía los comentarios. Se fusionaron igualmente, con su 🔴 y con bypass, y eso es peligroso: si el revisor avisa de cosas ya decididas, la gente aprende a no leerlo. core#43 le da los comentarios de los responsables como contexto y añade a las evals un caso con una decisión autorizada.

## Extensión E: trazabilidad y visibilidad del proceso

Con agentes trabajando solos durante buena parte del ciclo, la persona responsable necesita dos cosas que un ALM tradicional resuelve con reuniones: saber en qué punto está cada petición y qué espera de ella, y poder reconstruir después de dónde salió cada cambio que llegó a producción. La extensión E responde a las dos. Empezó como un informe de trazabilidad por versión y el responsable la amplió a un cuadro de mando de todo el proceso, con preguntas concretas: ¿quién abrió la petición, una persona o una alerta? ¿Qué falta, contestar o solo poner `aprobado`? ¿En qué estado están la spec y el código? ¿Están en verde sus checks? ¿Ha llegado a staging? ¿Ha hecho falta arreglar algo en core?

![Figura 14. Visibilidad del proceso: el colector y Flujo ALM leen GitHub (solo lectura) y Argo CD; la trazabilidad se genera al publicar cada versión.](figuras/visibilidad.png)

El responsable decidió tres cosas: el cuadro de mando vive en el clúster, porque es lo único que ve a la vez GitHub y Argo CD; la trazabilidad va dentro de cada Release y se genera al publicarla; y los fallos del proceso se ven como alertas en Grafana, pero no abren issues, porque son fallos de la plataforma y no peticiones de producto.

| Pieza | Repositorio | Qué hace |
|---|---|---|
| `trazabilidad.py` | core (core#39) | Al publicar una versión reconstruye cada PR que entra: origen de la petición (persona o alerta), quién puso `aprobado` y cuándo, la spec, quién escribió el código y cuántas rondas de `@claude` hubo, el veredicto del revisor automático, la aprobación humana o el bypass, los checks obligatorios y la promoción que lo llevó a staging. Añade una tabla a las notas de la Release y adjunta `trazabilidad.json`. Si falla, la versión se publica igual. 5 tests |
| Colector y panel «Proceso ALM» | gitops (gitops#22) | `estado_alm.py` publica en Prometheus la fase de cada petición, lo que espera a una persona, los workflows en rojo en `main`, si staging va por detrás, las promociones sustituidas, la caducidad del token y métricas DORA aproximadas. Siete alertas con `ambito="proceso"` van a un receptor vacío de Alertmanager, así que no pasan por el puente. 10 tests y 4 casos de promtool |
| Flujo ALM | gitops (gitops#29) | Aplicación web en `localhost:8088`. Cada petición es una fila y sus ocho etapas (petición, triage, decisión, spec, código, imagen, promoción y staging) son columnas alineadas, de modo que se puede leer una etapa de arriba abajo. Arriba, la cola de «Lo que te toca» con acciones concretas; al pulsar una casilla, una ficha con qué se hizo, quién, cuándo, los checks uno a uno y qué falta. Lee GitHub cada 30 segundos con peticiones condicionales. 3 tests |

### Cómo se llegó a Flujo ALM

El primer intento fue el panel de Grafana. Funcionaba como métricas, pero no respondía a la pregunta del responsable: quería ver el flujo entero de cada petición como una pipeline. La segunda versión fue una página publicada en claude.ai, alimentada por una foto de los datos que generaba un script con la API de GitHub. Hubo tres diseños: vías con estaciones, un plano de metro con las decisiones humanas como transbordos y, finalmente, una matriz con las etapas alineadas en columnas, que es la que se quedó.

El límite de esa página era que no podía estar en vivo: el visor bloquea cualquier llamada a `api.github.com` y no había conector de GitHub. Las alternativas eran una tarea programada que refrescara la foto, que el responsable descartó, o un servidor MCP local, que exigía instalar herramientas. El responsable pidió entonces que fuera una aplicación del clúster desplegada por GitOps, como el resto. Así se hizo, con el mismo patrón que el puente y el exportador: imagen oficial de Python fijada por digest, código en un ConfigMap, sin root y con el sistema de ficheros de solo lectura.

Una vuelta completa necesita unas 200 consultas a la API. Cada 30 segundos, eso agotaría la cuota del token en menos de una hora. Con peticiones condicionales (una respuesta 304 no gasta cuota) y guardando para siempre las comparaciones entre dos SHA, las vueltas siguientes cuestan unas 9 consultas.

### Lo que enseñó la trazabilidad

La primera versión con trazabilidad fue la v2.0.0 de app, con 13 PRs. La tabla mostró algo que nadie había visto: varios PRs del agente y del promotor se fusionaron sin aprobación vigente, con el bypass del administrador. En todos, un commit posterior (una ronda de `@claude`, una actualización del promotor) había descartado la aprobación anterior, o no se llegó a aprobar. El merge seguía haciéndolo una persona, así que el control humano existía, pero no quedaba registrado como aprobación. También mostró dos PRs fusionados con el revisor automático en rojo, por hallazgos sobre cambios que el responsable había autorizado en el propio PR; eso llevó a que el revisor lea las decisiones de los responsables (core#43), como se cuenta en la extensión D.

## Tarea 12: la demo y el cierre

La última tarea del plan era preparar la demo. El autor pidió un vídeo de menos de tres minutos montado por completo por el asistente, primero con subtítulos y sin voz. Salieron dos vídeos: uno de escenas animadas con datos reales y otro con una demo real grabada en el equipo del autor. En este apartado las horas están en UTC, como las guarda GitHub.

### Primer vídeo: escenas animadas

Las capturas de GitHub hechas desde la sesión salían sin estilos, porque el proxy bloquea sus hojas de estilo. El asistente dibujó entonces cada escena en HTML con los datos reales de la petición #44 (issue, triage, PRs, checks, promoción y horas, leídos de la API de GitHub), la grabó fotograma a fotograma con Playwright y montó el resultado con ffmpeg. La única captura real es la de Flujo ALM, que es una página propia y se ve igual desde la sesión.

El autor pidió tres rondas de cambios. Quiso el usuario anonimizado, las etapas renombradas (Build, Aceptación y Deploy), una fila con las pruebas de cada etapa, los logos de las herramientas y escenas propias para la operación, el mantenimiento, las evals y los límites del agente. También pidió quitar la escena de versiones, una línea de tiempo con las horas reales de cada paso del build y un diagrama de arquitectura al final. La versión final duraba 2:58.

### Segundo vídeo: la demo real

Después el autor quiso grabar una demo real: crear una issue, ver las pipelines, aprobar y comprobar el despliegue en Kubernetes. Su primera idea fue pedir un Swagger, pero la aplicación ya lo servía en `/docs`, porque FastAPI lo incluye de serie. La petición pasó a ser una ruta nueva, `GET /api/v2/productos/resumen`, que se ve en el Swagger antes y después del despliegue.

Antes de grabar, el asistente revisó los tres repositorios. Encontró un bloqueo que nadie había provocado: se había publicado una vulnerabilidad (CVE-2026-126360) en `opentelemetry-api` 1.45.1, la versión de `main`. Como `security / dependencies` revisa todo el lockfile, cualquier PR nuevo habría fallado, también los de la demo. Dependabot ya había abierto el arreglo (app#51). El autor lo fusionó y lo desplegó mientras lo grababa, y ese parche se convirtió en el segundo caso de uso.

| | Caso 1 · nueva funcionalidad | Caso 2 · parche de seguridad |
|---|---|---|
| Lo inicia | Una persona, con la plantilla de petición (issue #54) | Dependabot (app#51) |
| Agentes que intervienen | Triage, spec (#55), código (#56) y revisor | Revisor |
| Decisiones humanas | 4: `aprobado`, spec, código y promoción (gitops#34) | 2: merge y promoción (gitops#32) |
| Tiempo | Unos 18 minutos de la issue (12:56) al pod nuevo en staging | Unos 5 minutos del merge (12:09) a staging |
| Resultado | Ruta nueva con 161 líneas de tests, documentada en el Swagger | Dependencia sin la vulnerabilidad y checks desbloqueados para el resto de PRs |

![Figura 15. Los dos casos de uso de la demo: una funcionalidad pedida por una persona y un parche propuesto por Dependabot comparten el build, la promoción y la aprobación final.](figuras/demo.png)

### Montaje

Las grabaciones duraban 15 y 8 minutos, a 2560 píxeles de ancho y casi 1 GB cada una. El asistente las comprimió en el propio equipo del autor, a través del enlace de la aplicación de escritorio, y solo trajo a la sesión las copias en 1080p. Una primera versión con ffmpeg (3:24) aceleraba las esperas y quitaba las tomas en que Flujo ALM mostraba estados atrasados.

Para la versión final el autor instaló el plugin de Remotion, que compone el vídeo con componentes de React. Lleva una entrada, el ciclo con sus pruebas, una diapositiva antes de cada caso de uso, la demo con zoom a la parte de la pantalla que importa y la arquitectura animada. La voz se generó con Piper (la voz `davefx` en castellano, que el autor eligió entre cuatro) y la música la sintetizó el asistente para que no tuviera derechos de terceros. Hay dos versiones de 2:33, con voz para LinkedIn y sin voz para narrarla en la defensa. El proyecto de montaje está en `docs/demo` de core.

### Lo que enseñó la demo

| Hallazgo | Detalle |
|---|---|
| Flujo ALM se adelanta en Deploy | Da la etapa por hecha al fusionar el PR de gitops, no cuando Argo CD termina. Se diagnosticó en el código y el autor decidió no cambiarlo antes de grabar |
| Argo CD tarda hasta 3 minutos | Consulta el repositorio cada 3 minutos. En la demo se pulsó *Refresh* |
| Promoción del commit de la spec | El merge de la spec también abrió una promoción (gitops#33), que la del código dejó obsoleta |
| Una vulnerabilidad nueva bloquea todo | Con un CVE en `main`, ningún PR pasa los checks hasta que se aplica el parche. Es el comportamiento buscado, y la razón de mantener Dependabot |
| Puerto 3000 ocupado | Un Docker instalado como snap dentro de WSL arrancaba un Gitea en el mismo puerto que Grafana. El autor lo desinstaló |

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

| Síntoma | Solución |
|---|---|
| *You need to first save your workspace…* | Cerrar el *workspace* y abrir solo la carpeta del repositorio |
| `distro-services/ubuntu.sock: no such file or directory` | Activar WSL integration para Ubuntu en Docker Desktop o desactivar *Mount Wayland Socket* |
| `/run/secrets/agent/` vacío | La clave no estaba en la carpeta del equipo al crear el contenedor; copiarla y reconstruir |
| `start-agent.sh` falla con `$'\r'` | Saltos de línea de Windows; el `.gitattributes` del repo lo evita al volver a clonar |
| Triage con `is_error: true` y coste 0 | Token inválido; regenerarlo y validarlo |
| No se ven los artefactos de Actions | Están en la página *Summary* de la ejecución |
| `bwrap: No permissions to create a new namespace` | Añadir `--security-opt seccomp=unconfined` a `runArgs` y reconstruir el contenedor |
| `start-agent.sh: AGENT_APP_ID: Define AGENT_APP_ID` | La terminal está fuera del contenedor: *Dev Containers: Reopen in Container* y comprobar con `echo "$AGENT_APP_ID"` |
| `git push` rechaza la contraseña tras activar 2FA | Mover la etiqueta desde la web o iniciar sesión con `gh auth login` y `gh auth setup-git` |
| No aparece *Re-run all jobs* | La ejecución falló al arrancar; hacer un push nuevo a la rama del PR |
| `@claude` no hace nada | Comprobar que `agent-respond.yml` está en `main` de app y que el comentario está en un PR (no en un issue) y lo escribe un colaborador |
| El agente comenta que no ha podido completar la petición | La rama cambió mientras trabajaba o el modelo falló; revisar la ejecución enlazada en el comentario y volver a pedirlo |
| Al poner `aprobado` el bot comenta «El agente no ha empezado» | Leer el motivo: falta permiso de escritura, el issue tiene `triage:sospechoso` o ya existe la rama `spec/<issue>-…` |
| `image / build` falla en «Imágenes base fijadas por digest» | Copiar en el `FROM` el digest que trae la anotación |
| `release / publish` no puede subir a GHCR | El job que llama debe conceder `packages: write`, y el workflow reutilizable no puede declarar `permissions` a nivel de workflow |
| `release` falla con «Nada que publicar» | Desde la última versión solo hubo documentación, pruebas o especificaciones |
| `release` falla con «Imagen no publicada» | Esperar a que `supply-chain` termine en `main` para ese commit |
| Argo CD sin aplicaciones ni namespace `staging` | Aplicar `bootstrap/root-app.yaml` |
| `promote` falla con la clave vacía | Comprobar que el secreto está en el entorno `gitops-staging` y que app lo pasa explícitamente al workflow de core |
| «A JSON web token could not be decoded» | La clave está mal pegada; volver a pegarla o usar `gh secret set … < fichero.pem` |
| Un *Re-run* no recoge un arreglo de core | Lanzar una ejecución nueva con *Run workflow* |
| `read: -p: no coprocess` | La terminal es zsh: `printf 'Contraseña: '; read -s P; echo` |
| Se abre un issue de alerta justo después de desplegar | Revisar si la configuración llegó antes que la imagen; cerrar con la causa y sin `aprobado` |
| Grafana se reinicia con código 137 sin `OOMKilled` | Mirar los eventos del pod; si es el liveness, aplicar gitops#9 (WAL y más margen) |
| El agente rechaza la spec: «se esperaba una carpeta de spec nueva» | Con core v1.8.1 o posterior basta quitar y volver a poner `aprobado` |
| El agente dice que no pudo ejecutar comandos | Comprobar en el paso del sandbox que el runner es Ubuntu 24.04 y que aparece «Sandbox (bubblewrap) operativo» |
| Queda abierta una promoción antigua en gitops | Cerrarla sin fusionar: desplegaría una imagen anterior |
| El workflow `evals` falla sin crear jobs: «Unexpected value '1'» | Convertir la entrada con `fromJSON(inputs.repeticiones)` |
| `@claude` hace el cambio pero el bot dice que no ha podido completarlo y el job falla en «Post Run setup-uv» | Desactivar la caché de setup-uv en los jobs del agente (core#37) y repetir el comentario |
| Dependabot abre saltos mayores de acciones que el resto de workflows no usan | Fijar ese workflow por SHA como los demás y cerrar los PRs |
| Varias promociones abiertas en conflicto | Fusionar solo la más reciente: incluye las anteriores |
| Flujo ALM no muestra datos | Ver `localhost:8088/api/salud`; con un 403, añadir *Pull requests* y *Contents* de lectura al token y reiniciar el despliegue |
| La trazabilidad dice «todavía no» en staging | Falta aprobar la promoción que contiene el commit de la versión |
| `image / build` falla con exit 22 tras retirar una ruta | La prueba de humo de core no debe exigir un estado concreto (core#41) |
| El agente deja tests en rojo y dice que no puede tocarlos | Leer su explicación en el PR; si procede, autorizar con `@claude` qué tests puede adaptar |
| La versión de una retirada sale menor | Fusionar un PR con `!` en el título antes de lanzar `release` |
| `localhost:3000` abre otra aplicación | Buscar el proceso con `Get-NetTCPConnection -LocalPort 3000`; si es `wslrelay`, mirar dentro de WSL con `sudo ss -ltnp` |
| Argo CD tarda en desplegar después de fusionar la promoción | Pulsar *Refresh* en la aplicación: consulta el repositorio cada 3 minutos |
| Flujo ALM marca Deploy antes que Argo CD | Limitación conocida: comprobar el estado en Argo CD |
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
