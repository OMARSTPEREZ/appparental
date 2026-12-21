BEGIN;

CREATE OR REPLACE FUNCTION public.sst_estado_equipo(p_instalacion uuid)
RETURNS TABLE (
    equipo_id text,
    ultima_sincronizacion timestamptz,
    bateria integer
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $sst$
BEGIN
    IF auth.uid() IS NULL OR auth.jwt()->'app_metadata'->'sst_admin' IS DISTINCT FROM 'true'::jsonb THEN
        RAISE EXCEPTION 'Solo SST puede consultar el estado de equipos.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT d.id, d.last_seen,
           CASE WHEN d.last_seen IS NOT NULL AND d.battery_level BETWEEN 0 AND 100 THEN d.battery_level END
    FROM public.sst_equipos_kibbo AS enlace
    JOIN public.devices AS d ON d.id = enlace.equipo_id
    WHERE enlace.instalacion = p_instalacion;
END;
$sst$;

REVOKE ALL ON FUNCTION public.sst_estado_equipo(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_estado_equipo(uuid) TO authenticated;

COMMIT;
