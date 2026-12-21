BEGIN;

CREATE OR REPLACE FUNCTION public.sst_reportar_bateria(p_instalacion uuid, p_bateria integer)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    reportado_en timestamptz;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Se requiere una cuenta autenticada.' USING ERRCODE = '42501';
    END IF;
    IF p_bateria IS NULL OR p_bateria NOT BETWEEN 0 AND 100 THEN
        RAISE EXCEPTION 'Nivel de batería inválido.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.devices AS d
    SET battery_level = p_bateria, last_seen = clock_timestamp()
    FROM public.sst_equipos_kibbo AS k
    JOIN public.sst_dispositivos AS s ON s.instalacion = k.instalacion
    WHERE d.id = k.equipo_id AND s.instalacion = p_instalacion AND s.empleado_id = auth.uid()
    RETURNING d.last_seen INTO reportado_en;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La instalación no tiene un equipo asignado a esta cuenta.'
            USING ERRCODE = '42501';
    END IF;

    RETURN reportado_en;
END;
$sst$;

REVOKE ALL ON FUNCTION public.sst_reportar_bateria(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_reportar_bateria(uuid, integer) TO authenticated;

COMMIT;
