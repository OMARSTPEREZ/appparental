import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getBatteryLevelAsync } from 'expo-battery';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SST_SUPABASE_URL || 'https://wxysmazvegmtkhbwmxre.supabase.co';
const key = process.env.EXPO_PUBLIC_SST_SUPABASE_ANON_KEY || 'sb_publishable_X0YFQeOw-4M1n_K4q-de8g_1DR86_Xv';
const acceso = url && key ? createClient(url, key, {
  auth: { storage: AsyncStorage, storageKey: 'nexo-sst-empleado', detectSessionInUrl: false },
}) : null;

const cursos = [
  { id: 'induccion', titulo: 'Inducción SST', proceso: 'todos', texto: 'Ubica las rutas de evacuación y el punto de encuentro. Confirma con tu responsable los riesgos de tu labor y las medidas de control definidas.' },
  { id: 'incidentes', titulo: 'Reporte de incidentes', proceso: 'todos', texto: 'Sigue el protocolo de emergencia. Informa al responsable de SST y registra cuándo, dónde y qué ocurrió.' },
  { id: 'ergonomia', titulo: 'Ergonomía en el puesto', proceso: 'administrativo', texto: 'Ajusta el puesto a la tarea que realizas y alterna posturas durante la jornada. Reporta las molestias persistentes.' },
  { id: 'operacion', titulo: 'Verificación antes de iniciar', proceso: 'operativo', texto: 'Revisa el área, el equipo de trabajo y los elementos de protección definidos para la actividad. Informa cualquier condición insegura.' },
];


const AVISO_KEY = 'nexo-sst:aviso:1';
const INSTALACION_KEY = 'nexo-sst:instalacion';
const CODIGO_CORTO = /^[0-9]{6}$/;
const CODIGO_ANTERIOR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const codigoValido = (valor: string) => CODIGO_CORTO.test(valor) || CODIGO_ANTERIOR.test(valor);
type Proceso = 'administrativo' | 'operativo';
const nombresProceso: Record<Proceso, string> = { administrativo: 'Administrativo', operativo: 'Operativo' };

const roles = { administrador: 'Administrador', empleado: 'Empleado', aspirante: 'Aspirante' } as const;
type Rol = keyof typeof roles;
type EstadoEquipo = {
  equipo_id: string;
  ultima_sincronizacion: string | null;
  bateria: number | null;
};
type EquipoCorporativo = {
  instalacion: string;
  correo: string;
  proceso: Proceso;
  vinculado_en: string;
  conectado_a_kibbo: boolean;
  ultima_sincronizacion: string | null;
};

export function PortalEmpleado({ soloAdministrador = false }: { soloAdministrador?: boolean } = {}) {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [avisoLeido, setAvisoLeido] = useState(false);
  const [cargandoAviso, setCargandoAviso] = useState(true);
  const [rolElegido, setRolElegido] = useState<Rol | null>(soloAdministrador ? 'administrador' : null);
  const puedeIngresar = rolElegido !== 'empleado' || avisoLeido;
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [codigo, setCodigo] = useState('');
  const [proceso, setProceso] = useState<Proceso | null>(null);
  const [cargando, setCargando] = useState(Boolean(acceso));
  const [consultandoVinculo, setConsultandoVinculo] = useState(false);
  const [restaurarVinculo, setRestaurarVinculo] = useState(true);
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [cursoAbierto, setCursoAbierto] = useState<string | null>(null);
  const [correoEmpleado, setCorreoEmpleado] = useState('');
  const [procesoCodigo, setProcesoCodigo] = useState<Proceso>('administrativo');
  const [codigoEmitido, setCodigoEmitido] = useState('');
  const [verCodigos, setVerCodigos] = useState(false);
  const [equipoDetalle, setEquipoDetalle] = useState<EquipoCorporativo | null>(null);
  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipo | null>(null);
  const [consultaEquipo, setConsultaEquipo] = useState<'cargando' | 'listo' | 'pendiente' | 'error'>('listo');
  const [actualizacionEquipo, setActualizacionEquipo] = useState(0);
  const [equipoSeleccionado, setEquipoSeleccionado] = useState<string | null>(null);
  const [equiposDisponibles, setEquiposDisponibles] = useState<{ equipo_id: string }[] | null>(null);
  const [errorEquipos, setErrorEquipos] = useState('');
  const [equipos, setEquipos] = useState<EquipoCorporativo[]>([]);
  const [estadoEquipos, setEstadoEquipos] = useState<'cargando' | 'disponible' | 'pendiente' | 'error'>('cargando');

  useEffect(() => {
    let vigente = true;
    void AsyncStorage.getItem(AVISO_KEY).then(valor => {
      if (vigente) setAvisoLeido(valor === 'leido');
    }).catch(() => {}).finally(() => {
      if (vigente) setCargandoAviso(false);
    });
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (!acceso) return;
    const { data: { subscription } } = acceso.auth.onAuthStateChange((_evento, nuevaSesion) => {
      setSesion(nuevaSesion);
      if (!nuevaSesion) {
        setVerCodigos(false);
        setEquipoDetalle(null);
        setEquipoSeleccionado(null);
      }
      setCargando(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const empleadoId = sesion?.user.id;
  const esAdmin = sesion?.user.app_metadata.sst_admin === true;
  const rolAsignado = sesion?.user.app_metadata.sst_rol;
  const esAspirante = !esAdmin && rolAsignado === "aspirante";
  const nombreRol = esAdmin ? "Administrador"
    : rolAsignado === "empleado" ? "Empleado"
    : rolAsignado === "aspirante" ? "Aspirante"
    : "Sin rol asignado";

  useEffect(() => {
    if (!esAdmin || !empleadoId || !acceso) return;
    const cliente = acceso;
    let vigente = true;
    setEquipos([]);
    setEstadoEquipos('cargando');
    if (typeof window !== 'undefined' && window.history && window.location && window.location.pathname !== '/equipos-corporativos') {
      window.history.replaceState(null, '', '/equipos-corporativos');
    }
    void (async () => {
      try {
        const { data, error } = await cliente.rpc('sst_listar_equipos');
        if (!vigente) return;
        if (error) {
          setEstadoEquipos(error.code === 'PGRST202' ? 'pendiente' : 'error');
          return;
        }
        setEquipos(data ?? []);
        setEstadoEquipos('disponible');
      } catch {
        if (vigente) setEstadoEquipos('error');
      }
    })();
    return () => { vigente = false; };
  }, [esAdmin, empleadoId]);

  useEffect(() => {
    if (!acceso || !empleadoId || esAdmin || (!esAspirante && !avisoLeido) || !restaurarVinculo) return;
    const cliente = acceso;
    let vigente = true;
    setConsultandoVinculo(true);
    void AsyncStorage.getItem(INSTALACION_KEY).then(async instalacion => {
      if (instalacion) {
        const { data, error } = await cliente.rpc('sst_obtener_proceso', { p_instalacion: instalacion });
        if (error) throw error;
        if (vigente && (data === 'administrativo' || data === 'operativo')) setProceso(data);
      }
    }).catch(() => {
      if (vigente) setMensaje('No se pudo consultar el vínculo. Intenta nuevamente.');
    }).finally(() => {
      if (vigente) setConsultandoVinculo(false);
    });
    return () => { vigente = false; };
  }, [empleadoId, esAdmin, esAspirante, avisoLeido, restaurarVinculo]);

  const instalacionDetalle = equipoDetalle?.instalacion;
  const detalleEnlazado = equipoDetalle?.conectado_a_kibbo === true;
  const ultimaSincronizacionEquipo = estadoEquipo
    ? estadoEquipo.ultima_sincronizacion
    : equipoDetalle?.ultima_sincronizacion;
  useEffect(() => {
    setEstadoEquipo(null);
    if (!esAdmin || !acceso || !instalacionDetalle || !detalleEnlazado) {
      setConsultaEquipo('listo');
      return;
    }
    const cliente = acceso;
    let vigente = true;
    setConsultaEquipo('cargando');
    void (async () => {
      try {
        const { data, error } = await cliente.rpc('sst_estado_equipo', { p_instalacion: instalacionDetalle });
        if (!vigente) return;
        if (error) {
          setConsultaEquipo(error.code === 'PGRST202' ? 'pendiente' : 'error');
          return;
        }
        setEstadoEquipo(data?.[0] ?? null);
        setConsultaEquipo('listo');
      } catch {
        if (vigente) setConsultaEquipo('error');
      }
    })();
    return () => { vigente = false; };
  }, [esAdmin, instalacionDetalle, detalleEnlazado, actualizacionEquipo]);

  const registrarLectura = async () => {
    try {
      await AsyncStorage.setItem(AVISO_KEY, 'leido');
      setAvisoLeido(true);
    } catch {
      setMensaje('No se pudo guardar la confirmación en este dispositivo.');
    }
  };

  const vincular = async (codigoIngresado: string) => {
    if (!acceso) return;
    let instalacion = await AsyncStorage.getItem(INSTALACION_KEY);
    if (!instalacion) {
      const { data, error } = await acceso.rpc('sst_nueva_instalacion');
      if (error || typeof data !== 'string') throw new Error('No fue posible identificar esta instalación.');
      instalacion = data;
      await AsyncStorage.setItem(INSTALACION_KEY, instalacion);
    }
    const operacion = CODIGO_CORTO.test(codigoIngresado) ? 'sst_vincular_codigo_corto' : 'sst_vincular_dispositivo';
    const { data, error } = await acceso.rpc(operacion, {
      p_codigo: codigoIngresado,
      p_instalacion: instalacion,
    });
    if (error || (data !== 'administrativo' && data !== 'operativo')) {
      throw new Error('El código no está disponible para esta cuenta o instalación. Verifica el correo y consulta al responsable de SST si necesitas cambiar de dispositivo.');
    }
    setProceso(data);
    setCodigo('');
  };

  const iniciar = async () => {
    if (!acceso || ocupado || !rolElegido || !puedeIngresar) return;
    const codigoIngresado = codigo.trim();
    if (rolElegido === 'empleado' && codigoIngresado && !codigoValido(codigoIngresado)) {
      setMensaje('Ingresa el código de proceso completo.');
      return;
    }
    setMensaje('');
    setOcupado(true);
    setRestaurarVinculo(rolElegido === 'aspirante');
    try {
      const { data, error } = await acceso.auth.signInWithPassword({ email: correo.trim(), password: clave });
      if (error || !data.user) throw new Error('Revisa el correo y la contraseña e intenta nuevamente.');
      setClave('');
      const metadata = data.user.app_metadata;
      const rolReal = metadata.sst_admin === true ? 'administrador' : metadata.sst_rol || 'empleado';
      if (rolReal !== rolElegido) {
        await acceso.auth.signOut();
        throw new Error('Esta cuenta pertenece al rol ' + roles[rolReal as Rol] + '. Vuelve al selector para ingresar.');
      }
      if (rolReal === 'empleado') {
        const instalacion = await AsyncStorage.getItem(INSTALACION_KEY);
        if (instalacion) {
          const { data: procesoGuardado, error: errorVinculo } = await acceso.rpc('sst_obtener_proceso', { p_instalacion: instalacion });
          if (errorVinculo) throw new Error('No se pudo verificar el vínculo del dispositivo.');
          if (procesoGuardado === 'administrativo' || procesoGuardado === 'operativo') {
            setProceso(procesoGuardado);
            setCodigo('');
            return;
          }
        }
        if (codigoIngresado) await vincular(codigoIngresado);
        else setMensaje('Para completar el primer acceso, ingresa el código que te proporcionó SST.');
      }
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : 'No fue posible iniciar sesión.');
    } finally {
      setOcupado(false);
    }
  };

  const reintentarVinculo = async () => {
    if (!codigoValido(codigo.trim()) || ocupado) return;
    setMensaje('');
    setOcupado(true);
    try { await vincular(codigo.trim()); }
    catch (error) { setMensaje(error instanceof Error ? error.message : 'No fue posible vincular el dispositivo.'); }
    finally { setOcupado(false); }
  };

  const abrirCodigos = async () => {
    if (!acceso || !esAdmin) return;
    setVerCodigos(true);
    setCodigoEmitido('');
    setEquipoSeleccionado(null);
    setEquiposDisponibles(null);
    setErrorEquipos('');
    try {
      const { data, error } = await acceso.rpc('sst_equipos_disponibles');
      if (error) {
        setErrorEquipos(error.code === 'PGRST202' ? 'La selección de equipos está pendiente de habilitar en Supabase.' : 'No se pudieron consultar los equipos disponibles.');
      }
      setEquiposDisponibles(error ? [] : data ?? []);
    } catch {
      setErrorEquipos('No se pudieron consultar los equipos disponibles.');
      setEquiposDisponibles([]);
    }
  };

  const emitir = async () => {
    if (!acceso || !esAdmin || ocupado || !correoEmpleado.trim()) return;
    setOcupado(true);
    setMensaje('');
    setCodigoEmitido('');
    try {
      const datosCodigo = {
        p_correo: correoEmpleado.trim(),
        p_proceso: procesoCodigo,
      };
      const { data, error } = equipoSeleccionado
        ? await acceso.rpc('sst_emitir_codigo_con_equipo', { ...datosCodigo, p_equipo: equipoSeleccionado })
        : await acceso.rpc('sst_emitir_codigo_corto', datosCodigo);
      if (!error && equipoSeleccionado) {
        setEquiposDisponibles(lista => lista?.filter(equipo => equipo.equipo_id !== equipoSeleccionado) ?? []);
        setEquipoSeleccionado(null);
      }
      if (error || typeof data !== 'string') throw new Error('No se pudo emitir el código. Revisa el correo y tus permisos.');
      setCodigoEmitido(data);
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : 'No se pudo emitir el código.');
    } finally {
      setOcupado(false);
    }
  };

  const reportarBateria = async () => {
    if (!acceso || ocupado || !proceso || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return;
    setOcupado(true);
    setMensaje('');
    try {
      const instalacion = await AsyncStorage.getItem(INSTALACION_KEY);
      if (!instalacion) throw new Error('Primero vincula este teléfono con tu código de proceso.');
      const nivel = await getBatteryLevelAsync();
      if (!Number.isFinite(nivel) || nivel < 0 || nivel > 1) {
        throw new Error('Este dispositivo no informa el nivel de batería.');
      }
      const bateria = Math.round(nivel * 100);
      const { error } = await acceso.rpc('sst_reportar_bateria', {
        p_instalacion: instalacion,
        p_bateria: bateria,
      });
      if (error?.code === 'PGRST202') throw new Error('El envío de batería está pendiente de habilitar en Supabase.');
      if (error?.code === '42501') throw new Error('Solicita a SST que asigne un equipo a esta instalación.');
      if (error) throw new Error('No se pudo enviar el estado del equipo. Intenta nuevamente.');
      setMensaje('Reporte enviado a SST. Batería: ' + bateria + '%.');
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : 'No se pudo consultar el nivel de batería.');
    } finally {
      setOcupado(false);
    }
  };

  const cerrar = async () => {
    if (!acceso) return;
    const { error } = await acceso.auth.signOut();
    if (error) {
      setMensaje('No se pudo cerrar la sesión. Intenta nuevamente.');
      return;
    }
    setProceso(null);
    setConsultandoVinculo(false);
    setCursoAbierto(null);
    setCodigo('');
    setCodigoEmitido('');
    setMensaje('');
  };

  const disponibles = cursos.filter(curso => curso.proceso === 'todos' || curso.proceso === proceso);
  const campoCodigo = (
    <>
      <Text style={styles.nombre}>Código de proceso</Text>
      <Text style={styles.texto}>Se requiere para vincular esta instalación por primera vez.</Text>
      <TextInput accessibilityLabel="Código de proceso" style={styles.campo} value={codigo} onChangeText={setCodigo} autoCapitalize="none" autoCorrect={false} placeholder="Código que te proporcionó SST" maxLength={64} />
    </>
  );

  return (
    <ScrollView style={styles.fondo} contentContainerStyle={styles.contenedor} keyboardShouldPersistTaps="handled">
      <View style={styles.panel}>
        <Image source={require('../../assets/nexo-sst.png')} style={styles.logo} accessibilityLabel="Nexo SST" />
        <Text style={styles.marca}>Nexo SST</Text>
        {sesion && (
          <Text style={styles.rol}>Rol: {nombreRol}</Text>
        )}
        <Text accessibilityRole="header" style={styles.titulo}>{sesion ? esAdmin ? (verCodigos ? 'Códigos de proceso' : equipoDetalle ? 'Estado del equipo' : 'Equipos corporativos') : esAspirante ? 'Mi proceso' : proceso ? 'Mi formación' : 'Vincular dispositivo' : !rolElegido ? 'Selecciona tu rol' : !puedeIngresar ? 'Antes de comenzar' : 'Acceso de ' + roles[rolElegido].toLowerCase()}</Text>
        {(rolElegido === 'empleado' || (sesion && !esAdmin && !esAspirante)) && (
          <View style={styles.aviso}>
            <Text style={styles.nombre}>Gestión del teléfono corporativo</Text>
            <Text style={styles.texto}>Para vincular esta instalación, Nexo SST registra tu cuenta, el proceso asignado y un identificador de instalación. Consulta a SST la política de gestión del equipo y el canal para ejercer tus derechos.</Text>
            <Text style={styles.texto}>El acceso y los cursos usan conexión a internet. En este paso no se solicita acceso a la ubicación, la cámara ni el micrófono.</Text>
          </View>
        )}
        {cargando || (rolElegido === 'empleado' && cargandoAviso) ? <ActivityIndicator color="#11634F" /> : !sesion && !rolElegido ? (
          (Object.keys(roles) as Rol[]).map(rol => (
            <Pressable key={rol} accessibilityRole="button" onPress={() => setRolElegido(rol)} style={styles.curso}>
              <Text style={styles.nombre}>{roles[rol]}</Text>
            </Pressable>
          ))
        ) : !puedeIngresar ? (
          <Pressable accessibilityRole="button" onPress={() => void registrarLectura()} style={styles.boton}>
            <Text style={styles.botonTexto}>He leído el aviso. Continuar</Text>
          </Pressable>
        ) : sesion ? (
          <>
            <Text style={styles.texto}>{sesion.user.email}</Text>
            {esAdmin && equipoDetalle ? (
              <>
                <Pressable accessibilityRole="button" onPress={() => setEquipoDetalle(null)} style={styles.curso}>
                  <Text style={styles.nombre}>Volver a Equipos corporativos</Text>
                </Pressable>
                <View style={styles.curso}>
                  <Text style={styles.nombre}>{equipoDetalle.correo}</Text>
                  <Text style={styles.texto}>Proceso {nombresProceso[equipoDetalle.proceso]}</Text>
                  {estadoEquipo && <Text style={styles.texto}>{estadoEquipo.equipo_id}</Text>}
                </View>
                <View style={styles.indicadores}>
                  <View style={styles.indicador}>
                    <Text style={styles.texto}>Vínculo</Text>
                    <Text style={styles.nombre}>{detalleEnlazado ? 'Enlazado con Kibbo' : 'Pendiente'}</Text>
                  </View>
                  <View style={styles.indicador}>
                    <Text style={styles.texto}>Batería</Text>
                    <Text style={styles.nombre}>{estadoEquipo?.bateria != null ? estadoEquipo.bateria + '%' : 'Sin datos'}</Text>
                  </View>
                </View>
                <View style={styles.curso}>
                  <Text style={styles.nombre}>Última sincronización</Text>
                  <Text style={styles.texto}>{ultimaSincronizacionEquipo
                    ? new Date(ultimaSincronizacionEquipo).toLocaleString('es-CO')
                    : 'El equipo aún no ha enviado un reporte.'}</Text>
                </View>
                {consultaEquipo === 'pendiente' && <Text style={styles.texto}>La consulta de batería está pendiente de habilitar en Supabase.</Text>}
                {consultaEquipo === 'error' && <Text accessibilityRole="alert" style={styles.error}>No se pudo consultar el estado de Kibbo.</Text>}
                {detalleEnlazado && (
                  <Pressable accessibilityRole="button" disabled={consultaEquipo === 'cargando'} onPress={() => setActualizacionEquipo(valor => valor + 1)} style={styles.curso}>
                    <Text style={styles.nombre}>{consultaEquipo === 'cargando' ? 'Consultando…' : 'Actualizar estado'}</Text>
                  </Pressable>
                )}
              </>
            ) : esAdmin && !verCodigos ? (
              <>
                <Text style={styles.texto}>Nexo SST muestra la cuenta, el proceso y la fecha de vinculación. Los equipos enlazados con Kibbo también muestran la última sincronización.</Text>
                {estadoEquipos === 'cargando' && <ActivityIndicator color="#11634F" />}
                {estadoEquipos === 'pendiente' && <Text style={styles.texto}>El inventario de equipos está pendiente de habilitar en Supabase.</Text>}
                {estadoEquipos === 'error' && <Text accessibilityRole="alert" style={styles.error}>No se pudo consultar el inventario de equipos.</Text>}
                {estadoEquipos === 'disponible' && equipos.length === 0 && <Text style={styles.texto}>Aún no hay instalaciones vinculadas.</Text>}
                {estadoEquipos === 'disponible' && equipos.map(equipo => (
                  <Pressable key={equipo.instalacion} accessibilityRole="button" onPress={() => setEquipoDetalle(equipo)} style={styles.curso}>
                    <Text style={styles.nombre}>{equipo.correo}</Text>
                    <Text style={styles.texto}>{nombresProceso[equipo.proceso]} · Vinculado el {new Date(equipo.vinculado_en).toLocaleDateString('es-CO')}</Text>
                    <Text style={styles.texto}>{equipo.conectado_a_kibbo ? 'Enlazado con Kibbo' : 'Pendiente de enlazar con Kibbo'}</Text>
                    {equipo.ultima_sincronizacion && <Text style={styles.texto}>Última sincronización {new Date(equipo.ultima_sincronizacion).toLocaleString('es-CO')}</Text>}
                    <Text style={styles.nombre}>Ver detalle en Kibbo</Text>
                  </Pressable>
                ))}
                <Pressable accessibilityRole="button" onPress={() => void abrirCodigos()} style={styles.curso}>
                  <Text style={styles.nombre}>Códigos de proceso</Text>
                  <Text style={styles.texto}>Genera un código de vinculación para un empleado o aspirante.</Text>
                </Pressable>
              </>
            ) : esAdmin ? (
              <>
                <Pressable accessibilityRole="button" disabled={ocupado} onPress={() => { setVerCodigos(false); setMensaje(''); }} style={styles.curso}>
                  <Text style={styles.nombre}>Volver al panel</Text>
                </Pressable>
                <Text style={styles.nombre}>Correo del empleado o aspirante</Text>
                <TextInput accessibilityLabel="Correo del empleado o aspirante" style={styles.campo} value={correoEmpleado} onChangeText={setCorreoEmpleado} autoCapitalize="none" keyboardType="email-address" />
                {(['administrativo', 'operativo'] as const).map(opcion => (
                  <Pressable key={opcion} accessibilityRole="radio" accessibilityState={{ checked: procesoCodigo === opcion }} onPress={() => setProcesoCodigo(opcion)} style={styles.curso}>
                    <Text style={styles.nombre}>{procesoCodigo === opcion ? '● ' : '○ '}{nombresProceso[opcion]}</Text>
                  </Pressable>
                ))}
                <Text style={styles.nombre}>Equipo de Kibbo</Text>
                {equiposDisponibles === null && <ActivityIndicator color="#11634F" />}
                {!!errorEquipos && <Text style={styles.texto}>{errorEquipos}</Text>}
                {equiposDisponibles?.length === 0 && !errorEquipos && <Text style={styles.texto}>No hay equipos disponibles para asignar.</Text>}
                {equiposDisponibles !== null && (
                  <Pressable accessibilityRole="radio" accessibilityState={{ checked: equipoSeleccionado === null }} disabled={ocupado} onPress={() => setEquipoSeleccionado(null)} style={styles.curso}>
                    <Text style={styles.nombre}>{equipoSeleccionado === null ? '● ' : '○ '}Sin asignar equipo</Text>
                  </Pressable>
                )}
                {equiposDisponibles?.map(equipo => (
                  <Pressable key={equipo.equipo_id} accessibilityRole="radio" accessibilityState={{ checked: equipoSeleccionado === equipo.equipo_id }} disabled={ocupado} onPress={() => setEquipoSeleccionado(equipo.equipo_id)} style={styles.curso}>
                    <Text style={styles.nombre}>{equipoSeleccionado === equipo.equipo_id ? '● ' : '○ '}{equipo.equipo_id}</Text>
                  </Pressable>
                ))}
                <Pressable accessibilityRole="button" disabled={ocupado || !correoEmpleado.trim()} onPress={() => void emitir()} style={[styles.boton, (ocupado || !correoEmpleado.trim()) && styles.atenuado]}><Text style={styles.botonTexto}>Generar código</Text></Pressable>
                {!!codigoEmitido && <Text selectable style={styles.texto}>Código permanente y único para esta cuenta y una sola instalación. {codigoEmitido}</Text>}
              </>
            ) : esAspirante ? (
              consultandoVinculo ? <ActivityIndicator color="#11634F" /> : proceso ? (
                <Text style={styles.nombre}>Proceso confirmado: {nombresProceso[proceso]}</Text>
              ) : (
                <>
                  <Text style={styles.texto}>Ingresa el código que te entregó SST. Al confirmarlo, Nexo SST vincula tu cuenta, tu proceso y esta instalación.</Text>
                  {campoCodigo}
                  <Pressable accessibilityRole="button" disabled={ocupado || !codigoValido(codigo.trim())} onPress={() => void reintentarVinculo()} style={[styles.boton, (ocupado || !codigoValido(codigo.trim())) && styles.atenuado]}>
                    <Text style={styles.botonTexto}>Confirmar código</Text>
                  </Pressable>
                </>
              )
            ) : proceso ? (
              <>
                <Text style={styles.nombre}>Proceso {nombresProceso[proceso]}</Text>
                {disponibles.map(curso => (
                  <View style={styles.curso} key={curso.id}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: cursoAbierto === curso.id }} onPress={() => setCursoAbierto(cursoAbierto === curso.id ? null : curso.id)}>
                      <Text style={styles.nombre}>{curso.titulo}</Text>
                    </Pressable>
                    {cursoAbierto === curso.id && <Text style={styles.texto}>{curso.texto}</Text>}
                  </View>
                ))}
              </>
            ) : consultandoVinculo ? <ActivityIndicator color="#11634F" /> : (
              <>
                {campoCodigo}
                <Pressable accessibilityRole="button" disabled={ocupado || !codigoValido(codigo.trim())} onPress={() => void reintentarVinculo()} style={[styles.boton, (ocupado || !codigoValido(codigo.trim())) && styles.atenuado]}><Text style={styles.botonTexto}>Vincular dispositivo</Text></Pressable>
              </>
            )}
            {!esAdmin && proceso && (Platform.OS === 'android' || Platform.OS === 'ios') && (
              <View style={styles.curso}>
                <Text style={styles.nombre}>Estado del teléfono</Text>
                <Text style={styles.texto}>Al enviar un reporte, SST recibe el nivel de batería y la hora del envío.</Text>
                <Pressable accessibilityRole="button" disabled={ocupado} onPress={() => void reportarBateria()} style={[styles.boton, ocupado && styles.atenuado]}>
                  <Text style={styles.botonTexto}>Enviar estado del teléfono</Text>
                </Pressable>
              </View>
            )}
            <Pressable accessibilityRole="button" disabled={ocupado} onPress={() => void cerrar()} style={styles.boton}><Text style={styles.botonTexto}>Cerrar sesión</Text></Pressable>
          </>
        ) : (
          <>
            {!acceso && <Text style={styles.texto}>El acceso corporativo está pendiente de habilitar.</Text>}
            <Text style={styles.nombre}>Correo corporativo</Text>
            <TextInput accessibilityLabel="Correo corporativo" style={styles.campo} value={correo} onChangeText={setCorreo} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
            <Text style={styles.nombre}>Contraseña</Text>
            <TextInput accessibilityLabel="Contraseña" style={styles.campo} value={clave} onChangeText={setClave} secureTextEntry autoComplete="current-password" />
            {rolElegido === 'empleado' && campoCodigo}
            <Pressable accessibilityRole="button" disabled={!acceso || ocupado || !correo.trim() || !clave} onPress={() => void iniciar()} style={({ pressed }) => [styles.boton, (!acceso || ocupado || !correo.trim() || !clave || pressed) && styles.atenuado]}>
              <Text style={styles.botonTexto}>{ocupado ? 'Ingresando…' : 'Iniciar sesión'}</Text>
            </Pressable>

          </>
        )}
        {!sesion && rolElegido && (
          <Pressable accessibilityRole="button" disabled={ocupado} onPress={() => { setRolElegido(null); setCorreo(''); setClave(''); setCodigo(''); setMensaje(''); }} style={styles.curso}>
            <Text style={styles.nombre}>Volver a elegir rol</Text>
          </Pressable>
        )}
        {!!mensaje && <Text accessibilityRole="alert" style={styles.error}>{mensaje}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rol: { alignSelf: 'flex-start', backgroundColor: '#DDECE6', color: '#104638', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, fontSize: 13, fontWeight: '700' },
  indicadores: { flexDirection: 'row', gap: 8 },
  indicador: { flex: 1, backgroundColor: '#DDECE6', borderRadius: 10, padding: 12 },
  fondo: { flex: 1, backgroundColor: '#F4F7F4' },
  contenedor: { padding: 24, paddingTop: 48, flexGrow: 1, alignItems: 'center' },
  panel: { width: '100%', maxWidth: 520, gap: 12 },
  logo: { width: 54, height: 54, borderRadius: 14 },
  marca: { color: '#11634F', fontSize: 18, fontWeight: '800' },
  titulo: { fontSize: 32, fontWeight: '900', color: '#102D26' },
  aviso: { backgroundColor: '#E1ECE6', borderRadius: 12, padding: 14, gap: 4 },
  texto: { color: '#29433A', fontSize: 16, lineHeight: 24 },
  nombre: { color: '#102D26', fontSize: 16, fontWeight: '700' },
  campo: { backgroundColor: 'white', borderColor: '#B8CDC3', borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16, color: '#102D26' },
  boton: { backgroundColor: '#11634F', padding: 14, borderRadius: 8, alignItems: 'center' },
  botonTexto: { color: 'white', fontWeight: '800', fontSize: 16 },
  atenuado: { opacity: 0.5 },
  error: { color: '#9C2436', fontSize: 16 },
  curso: { backgroundColor: 'white', borderColor: '#D9E5DF', borderWidth: 1, borderRadius: 10, padding: 14, gap: 8 },
});
