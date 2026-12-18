# Glucose para BUSY Bar

Muestra tu glucosa de FreeStyle Libre en una BUSY Bar, a través de LibreLinkUp. Corre en la propia bar, por Wi-Fi.

> **No es un dispositivo médico.** Es solo informativa. No tiene alarmas, y las lecturas pueden llegar tarde, faltar o estar mal.
> No la uses para decidir tratamientos ni dosis, y dejá activas las alarmas de la app de Libre.
>
> **No es oficial.** Abbott no la hizo, no la avala ni le da soporte. LibreLinkUp no tiene una API pública: la app puede
> dejar de andar en cualquier momento, y los términos de Abbott podrían no permitir este tipo de acceso.

Muestra el valor, la tendencia y el gráfico de las últimas 1, 3, 6 o 12 horas, con tus límites marcados,
una etiqueta OK / BAJO / ALTO y los días que le quedan al sensor.

## Instalación

Necesitás una BUSY Bar con firmware 1.6.2 o posterior, conectada a Wi-Fi.

1. En la app de Libre, compartí tus datos con una cuenta de LibreLinkUp. En LibreLinkUp, aceptá la invitación y comprobá que ves las lecturas.
2. Descargá el archivo `.tgz` desde el [catálogo de apps](https://apps.busy.app), o compilalo vos (ver Development en el README en inglés).
3. Conectá la bar por USB, abrí http://10.0.4.20, entrá a **Apps > Add app** y subí el archivo.
4. Abrí **Glucose** ahí mismo, escribí el email y la clave de LibreLinkUp, elegí **Espanol** en Language y tocá **Start**.

La clave queda guardada en la bar sin cifrar: usá una que no tengas en otro servicio.
Si usás un sensor Plus (15 días), poné 15 en **Sensor length** para que los días restantes salgan bien.
Si tu cuenta sigue a varias personas, elegí cuál mostrar en **Person to show** y verificá el nombre en la pantalla trasera.

Rueda: horas del gráfico. OK: actualizar. Atrás: salir.
