BEGIN;

CREATE TABLE IF NOT EXISTS public.sst_codigos_proceso (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    proceso text NOT NULL CHECK (proceso IN ('administrativo', 'operativo')),
    correo text NOT NULL,
    emitido_por uuid NOT NULL REFERENCES auth.users(id),
    usado_en timestamptz
);

CREATE TABLE IF NOT EXISTS public.sst_dispositivos (
    instalacion uuid PRIMARY KEY,
    empleado_id uuid NOT NULL REFERENCES auth.users(id),
    proceso text NOT NULL CHECK (proceso IN ('administrativo', 'operativo')),
    codigo uuid NOT NULL UNIQUE REFERENCES public.sst_codigos_proceso(codigo),
    vinculado_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sst_codigos_proceso ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sst_dispositivos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sst_codigos_proceso, public.sst_dispositivos FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sst_emitir_codigo(p_correo text, p_proceso text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    resultado uuid;
BEGIN
    IF auth.uid() IS NULL OR auth.jwt()->'app_metadata'->'sst_admin' IS DISTINCT FROM 'true'::jsonb THEN
        RAISE EXCEPTION 'Solo SST puede emitir codigos.' USING ERRCODE = '42501';
    END IF;
    IF p_correo IS NULL OR length(p_correo) > 320 OR trim(p_correo) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
        RAISE EXCEPTION 'Correo invalido.' USING ERRCODE = '22023';
    END IF;
    IF p_proceso IS NULL OR p_proceso NOT IN ('administrativo', 'operativo') THEN
        RAISE EXCEPTION 'Proceso invalido.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.sst_codigos_proceso (correo, proceso, emitido_por)
    VALUES (lower(trim(p_correo)), p_proceso, auth.uid())
    RETURNING codigo INTO resultado;
    RETURN resultado;
END;
$sst$;

CREATE OR REPLACE FUNCTION public.sst_nueva_instalacion()
RETURNS uuid LANGUAGE sql SET search_path = ''
AS $sst$ SELECT gen_random_uuid() $sst$;

CREATE OR REPLACE FUNCTION public.sst_obtener_proceso(p_instalacion uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $sst$
    SELECT proceso FROM public.sst_dispositivos
    WHERE instalacion = p_instalacion AND empleado_id = auth.uid()
$sst$;

CREATE OR REPLACE FUNCTION public.sst_vincular_dispositivo(p_codigo uuid, p_instalacion uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    registro public.sst_codigos_proceso%ROWTYPE;
    proceso_vinculado text;
    correo_empleado text := lower(auth.jwt()->>'email');
BEGIN
    IF auth.uid() IS NULL OR p_instalacion IS NULL OR correo_empleado IS NULL THEN
        RAISE EXCEPTION 'Sesion o instalacion invalida.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO registro FROM public.sst_codigos_proceso WHERE codigo = p_codigo FOR UPDATE;
    IF NOT FOUND OR registro.correo <> correo_empleado THEN
        RAISE EXCEPTION 'Codigo no disponible para esta cuenta.' USING ERRCODE = '22023';
    END IF;

    SELECT proceso INTO proceso_vinculado FROM public.sst_dispositivos
    WHERE instalacion = p_instalacion AND empleado_id = auth.uid() AND codigo = p_codigo;
    IF FOUND THEN
        RETURN proceso_vinculado;
    END IF;
    IF registro.usado_en IS NOT NULL THEN
        RAISE EXCEPTION 'Codigo ya vinculado a otra instalacion.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.sst_dispositivos (instalacion, empleado_id, proceso, codigo)
    VALUES (p_instalacion, auth.uid(), registro.proceso, p_codigo);
    UPDATE public.sst_codigos_proceso SET usado_en = now() WHERE codigo = p_codigo;
    RETURN registro.proceso;
END;
$sst$;

REVOKE ALL ON FUNCTION public.sst_emitir_codigo(text,text), public.sst_nueva_instalacion(),
    public.sst_obtener_proceso(uuid), public.sst_vincular_dispositivo(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_emitir_codigo(text,text), public.sst_nueva_instalacion(),
    public.sst_obtener_proceso(uuid), public.sst_vincular_dispositivo(uuid,uuid) TO authenticated;
COMMIT;
