BEGIN;

CREATE TABLE IF NOT EXISTS public.sst_equipos_kibbo (
    instalacion uuid PRIMARY KEY REFERENCES public.sst_dispositivos(instalacion) ON DELETE CASCADE,
    equipo_id text NOT NULL UNIQUE REFERENCES public.devices(id) ON DELETE CASCADE
);

ALTER TABLE public.sst_equipos_kibbo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sst_equipos_kibbo FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sst_listar_equipos()
RETURNS TABLE (
    instalacion uuid,
    correo text,
    proceso text,
    vinculado_en timestamptz,
    conectado_a_kibbo boolean,
    ultima_sincronizacion timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $sst$
BEGIN
    IF auth.uid() IS NULL OR auth.jwt()->'app_metadata'->'sst_admin' IS DISTINCT FROM 'true'::jsonb THEN
        RAISE EXCEPTION 'Solo SST puede consultar equipos.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT s.instalacion, c.correo, s.proceso, s.vinculado_en, d.id IS NOT NULL, d.last_seen
    FROM public.sst_dispositivos AS s
    JOIN public.sst_codigos_proceso AS c ON c.codigo = s.codigo
    LEFT JOIN public.sst_equipos_kibbo AS k ON k.instalacion = s.instalacion
    LEFT JOIN public.devices AS d ON d.id = k.equipo_id
    ORDER BY s.vinculado_en DESC, s.instalacion;
END;
$sst$;

REVOKE ALL ON FUNCTION public.sst_listar_equipos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_listar_equipos() TO authenticated;

COMMIT;
