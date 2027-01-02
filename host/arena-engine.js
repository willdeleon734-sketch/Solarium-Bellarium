'use strict';
function createArena(opts={}){
const timed=opts.local===true&&opts.timed===true,MATCH_DURATION=600000;
const SHIPS=Object.freeze({classic:{damage:12,radius:580},hd:{damage:12,radius:580},aurora:{damage:14,radius:500},vortex:{damage:10,radius:740},titan:{damage:13,radius:640},helix:{damage:15,radius:680},quasar:{damage:17,radius:620},eclipse:{damage:18,radius:760},seraph:{damage:20,radius:820}});
const shipModel=v=>Object.prototype.hasOwnProperty.call(SHIPS,v)?v:'hd';
const shipSpec=p=>SHIPS[shipModel(p.modelo)];
const MODULE_CATALOG=Object.freeze({"ion":{"name":"Propulsor Íon","slot":"propulsao","price":400,"speed":100,"rate":20,"damage":0,"cooling":0,"icon":0},"flux":{"name":"Estabilizador Flux","slot":"propulsao","price":650,"speed":70,"rate":0,"damage":40,"cooling":0,"icon":1},"vector":{"name":"Vetor Quântico","slot":"propulsao","price":1350,"speed":140,"rate":0,"damage":0,"cooling":80,"icon":2},"prism":{"name":"Lente Prisma","slot":"armas","price":550,"speed":0,"rate":20,"damage":100,"cooling":0,"icon":3},"pulse":{"name":"Sincronizador Pulso","slot":"armas","price":1000,"speed":0,"rate":40,"damage":50,"cooling":0,"icon":4},"nova":{"name":"Capacitor Nova","slot":"armas","price":1650,"speed":20,"rate":0,"damage":130,"cooling":0,"icon":5},"cryo":{"name":"Reator Cryo","slot":"nucleo","price":600,"speed":30,"rate":0,"damage":0,"cooling":120,"icon":6},"router":{"name":"Roteador Éter","slot":"nucleo","price":1150,"speed":0,"rate":20,"damage":40,"cooling":60,"icon":7},"singularity":{"name":"Matriz Singular","slot":"nucleo","price":2200,"speed":50,"rate":0,"damage":50,"cooling":80,"icon":8}});
const MODULE_SLOTS=Object.freeze(['propulsao','armas','nucleo']);
const MODULE_CAPS=Object.freeze({speed:220,damage:220,rate:80,cooling:200});
const MODULE_ZERO=Object.freeze({speed:0,damage:0,rate:0,cooling:0});
const MODULE_KEYS=Object.keys(MODULE_CAPS);
function cleanModuleLoadouts(raw,allowedModels,allowedModules=null){
 const out={};if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 for(const model of allowedModels){
  if(!Object.prototype.hasOwnProperty.call(raw,model))continue;
  const entry=raw[model];if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
  const valid={};
  for(const slot of MODULE_SLOTS){
   const id=entry[slot];
   if(typeof id!=='string'||!Object.prototype.hasOwnProperty.call(MODULE_CATALOG,id)||MODULE_CATALOG[id].slot!==slot||(allowedModules&&!allowedModules.has(id)))continue;
   valid[slot]=id;
  }
  if(Object.keys(valid).length)out[model]=valid;
 }
 return out;
}
function moduleTotals(loadout){
 if(!loadout)return MODULE_ZERO;
 const result={...MODULE_ZERO};
 for(const slot of MODULE_SLOTS){
  const id=loadout[slot],m=typeof id==='string'&&Object.prototype.hasOwnProperty.call(MODULE_CATALOG,id)?MODULE_CATALOG[id]:null;
  if(!m||m.slot!==slot)continue;
  for(const key of MODULE_KEYS)result[key]=Math.min(MODULE_CAPS[key],result[key]+m[key]);
 }
 return result;
}
function moduleMultiplier(points){return 1+points/10000;}

function setModuleLoadouts(p,raw){
 p.moduleLoadouts=cleanModuleLoadouts(raw,Object.keys(SHIPS));p.moduleStats={};
 for(const [model,loadout] of Object.entries(p.moduleLoadouts))p.moduleStats[model]=moduleTotals(loadout);
}
function activeModules(p){return p.pilot||p.bot?MODULE_ZERO:(p.moduleStats?.[shipModel(p.modelo)]||MODULE_ZERO);}
function shipWeaponDamage(p){return (shipSpec(p).damage+p.danoBonus)*salvoCount(p.nivel)*moduleMultiplier(activeModules(p).damage);}

const TACTICAL={returnRange:80,stockMax:6};
const BOMB={stock:3,dropChance:.16,pickupCap:12,activeCap:16,flight:800,burst:650,range:480,minRange:100};
const SONIC={damage:1.4,range:.7,width:14,impulse:5,shiftCooldown:3000};
const SONIC_MODELS=new Set(['quasar','eclipse','seraph']);
function isSonic(p){return !p.pilot&&SONIC_MODELS.has(p.modelo);}
function sonicRange(){return CONFIG.velocidadeTiro*CONFIG.vidaTiro*SONIC.range;}
const SHIP_SPECIALS=Object.freeze({
 classic:{name:'Freio',desc:'Retropropulsão: reduz a inércia atual em 75%.',cd:8000},
 hd:{name:'Refrigerar',desc:'Resfria 45 pontos e reduz bloqueio do turbo em até 2 s.',cd:18000},
 aurora:{name:'Luz vital',desc:'Recupera até 60 HP.',cd:30000},
 vortex:{name:'Coletor',desc:'Atrai até 8 moedas num raio de 200 u.',cd:14000},
 titan:{name:'Escudo',desc:'Proteção contra dano por 1,5 s.',cd:30000},
 helix:{name:'Recarga',desc:'Reduz a recarga restante do flash em até 2 s.',cd:15000},
 quasar:{name:'Ressonância',desc:'Próxima onda causa 15% mais dano (até 5 s).',cd:18000},
 eclipse:{name:'Desvio',desc:'Salto lateral de 70 u, preservando a inércia.',cd:16000},
 seraph:{name:'Propulsão',desc:'Aceleração 15% maior por 4 s.',cd:22000}
});
function specialSpeed(n,model){return !n.pilot&&model==='seraph'&&n.specialModel===model&&n.specialTime>0?1.15:1;}
function specialCharge(n,model,wave){if(wave&&model==='quasar'&&n.specialModel===model&&n.specialTime>0){n.specialTime=0;return 1.15;}return 1;}
function clearSpecial(n){n.specialTime=0;n.specialModel='';}
function normalizeSpecial(n){n.sonicPolarity=n.sonicPolarity===1?1:-1;n.specialCd=clamp(Number(n.specialCd)||0,0,30000);clearSpecial(n);}
function advanceSpecial(n,dt){n.specialCd=Math.max(0,(n.specialCd||0)-dt);if(n.pilot||n.morto)clearSpecial(n);else n.specialTime=Math.max(0,(n.specialTime||0)-dt);}
const sonicHitTargets=new WeakMap(),sonicShiftUntil=new WeakMap();
function sonicFirstHit(t,o){let hits=sonicHitTargets.get(t);if(!hits){hits=new WeakSet();sonicHitTargets.set(t,hits);}if(hits.has(o))return false;hits.add(o);return true;}
function applySonicShift(o,t,owner,clock){
 if((sonicShiftUntil.get(o)||0)>clock)return;
 const pull=t.polarity===1,dx=pull?owner.x-o.x:t.vx,dy=pull?owner.y-o.y:t.vy,d=Math.hypot(dx,dy);
 if(d<.001)return;
 const shift=pull?Math.min(SONIC.impulse,d):SONIC.impulse;
 o.x+=dx/d*shift;o.y+=dy/d*shift;sonicShiftUntil.set(o,clock+SONIC.shiftCooldown);
}

const EMPTY_MEDKITS=Object.freeze([]),EMPTY_MASTERY=Object.freeze({});
const SURV={oxygen:60000,hp:160,rebuild:5,damage:7,dash:180,dashStart:48,dashTime:220,shotRange:420,accel:1.65,drag:.975,maxSpeed:7.5};
const MOBILITY={flash:220,warpRange:115,warpCooldown:1500};
const SHIP_PRICE={classic:0,hd:0,aurora:300,vortex:600,titan:950,helix:1400,quasar:2200,eclipse:3500,seraph:6000};
const CONFIG = {

  /* NAVE */
  naveVelocidade:0.5,
  naveVelocidadeTurbo:4.5,
  tempoBloqueioTurboSuperaquecimento:10000,
  tempoLentidaoSuperaquecimento:3000,
  fatorLentidaoSuperaquecimento:0.90,
  quantidadeMaxCometas:1,
  intervaloCometa:16000,
  distanciaGeracaoCometa:850,
  distanciaCometaMin:420,
  distanciaCometaMax:1100,
  velocidadeCometaMin:1.2,
  velocidadeCometaMax:2.4,
  temperaturaMax:100,
  taxaAquecimento:1.5,
  taxaResfriamento:0.35,
  poderMax:100,

  /* FÍSICA */
  constanteGravitacional:0.65,
  gravidadeSolAumentada:60,
  duracaoGravidadeAumentada:5000,
  distanciaMaxGravidade:800,
  distanciaMinSeguranca:15,
  distanciaMinSegurancaMagnetismo:60,
  forcaMagnetismoSol:0.85,
  fatorTransicao:0.05,
  distanciaTrocaSistema:700,
  margemTrocaSistema:0.90,
  tempoProtecaoTrocaSistema:1800,
  toleranciaTrajetoriaTroca:28,

  /* ÓRBITA */
  velocidadeOrbitalBase:2.2,
  raioOrbitaMax:400,

  /* COMBATE */
  hpNave:2000, nivelMax:15, maxSuns:3, removeRange:110, flashRecarga:5000, curaDrop:400, chanceCura:.35, alcanceTiro:790, vidaTiro:58, respawnDistancia:1050, pulsoRecarga:10000, pulsoDuracao:1600,
  quantidadeAsteroides:2,
  vidaAsteroide:60,
  danoTiro:12,
  velocidadeTiro:10,
  forcaRepulsaoAsteroides:0.2,

  /* BURACO NEGRO */
  forcaBuracoNegro:6,
  tempoDuracaoBuracoNegro:15000,
  tempoMaximoBuracoNegro:30000,
  danoPorSegundoBuracoNegro:8,
  tamanhoMaxBuracoNegro:500,
  distanciaDanoBuracoNegro:350,

  /* PLANETAS */
  hpPlaneta:100,
  danoColisaoPlanetas:15,
  distanciaColetaPlaneta:25,

  /* SOL */
  hpSol:500,

  /* ET */
  etVelocidade:5,
  etRaioExplosao:60,
  etDanoExplosao:18,
  etDistanciaExplosao:25,

  /* XP */
  xpPorAsteroide:35,
  xpPorNivel:100,

  /* OURO */
  valorOuro:1,
  maxOurosNaTela:30,
  distanciaColeta:30,

  /* ARTEFATOS */
  duracaoArtefato:70000,
  duracaoFragmentoLaranja:25000,

  /* MAPA */
  tamanhoMinimapa:200,
  margemMinimapa:8,
  alcanceMinimapa:3000,

  /* ESTRELAS */
  quantidadeEstrelas:400,
  raioCoberturaEstrelas:2500,

  /* DROP */
  chanceDropET:0.25,
  chanceDropArtefatoSol:0.42,
  chanceDropBuracoNegro:0.28,

  /* SPAWN */
  chanceSpawnArtefatoSolMapa:0.0058,
  chanceSpawnArtefatoBNMapa:0.0006,
  chanceSpawnFragmentoMapa:0.0005,

  /* VISUAL */
  corFundo:'#050510',
  zoomInicial:0.8,
  zoomMin:0.4,
  zoomMax:2,
  passoZoom:0.15,

  /* TRAJETÓRIA */
  tamanhoRastro:90,
  alphaRastro:0.35,

  /* EVENTOS */
  intervaloEventoMin:18000,
  intervaloEventoMax:35000
};


/* =========================================================
   SIGNOS
   ========================================================= */

const SIGNOS = [

 {nome:'Áries',elemento:'Fogo',cor:'#ff4444',raio:10,massa:12,dano:18,brilho:22,poder:'Fúria'},
 {nome:'Touro',elemento:'Terra',cor:'#ddff44',raio:14,massa:18,dano:10,brilho:18,poder:'Fortaleza'},
 {nome:'Gêmeos',elemento:'Ar',cor:'#44ff88',raio:11,massa:11,dano:15,brilho:20,poder:'Duplicação'},
 {nome:'Câncer',elemento:'Água',cor:'#44ffff',raio:13,massa:16,dano:12,brilho:21,poder:'Proteção'},
 {nome:'Leão',elemento:'Fogo',cor:'#ffaa22',raio:15,massa:20,dano:22,brilho:24,poder:'Domínio'},
 {nome:'Virgem',elemento:'Terra',cor:'#aaff66',raio:11,massa:13,dano:9,brilho:17,poder:'Precisão'},
 {nome:'Libra',elemento:'Ar',cor:'#66ffff',raio:12,massa:14,dano:13,brilho:19,poder:'Equilíbrio'},
 {nome:'Escorpião',elemento:'Água',cor:'#ff44aa',raio:13,massa:17,dano:20,brilho:23,poder:'Veneno'},
 {nome:'Sagitário',elemento:'Fogo',cor:'#ffdd44',raio:12,massa:13,dano:17,brilho:20,poder:'Caça'},
 {nome:'Capricórnio',elemento:'Terra',cor:'#8888ff',raio:14,massa:19,dano:14,brilho:18,poder:'Resistência'},
 {nome:'Aquário',elemento:'Ar',cor:'#44ddff',raio:12,massa:15,dano:16,brilho:21,poder:'Energia'},
 {nome:'Peixes',elemento:'Água',cor:'#ff66ff',raio:11,massa:12,dano:11,brilho:22,poder:'Regeneração'}

];



function distancia(a,b,c,d){
  return Math.hypot(a-c,b-d);
}

function clamp(v,min,max){
  return Math.max(min,Math.min(max,v));
}


function encontrarSolMaisProximo(x,y,ownerId){

  if(!estado.sois.length)
    return null;

  let resultado=null;
  let menor=Infinity;

  estado.sois.forEach(sol=>{
    if(ownerId!==undefined&&sol.ownerId!==ownerId)return;

    const d=distancia(
      sol.x,sol.y,
      x,y
    );

    if(d<menor){
      menor=d;
      resultado=sol;
    }

  });

  return resultado;
}


function colocarSolAqui(){

  const nave=estado.nave;

  const cores=[
    '#ffdd00',
    '#ff9933',
    '#55ccff',
    '#ffffff',
    '#dd66ff'
  ];

  const cor=
    cores[
      estado.sois.length%
      cores.length
    ];

  const sol={
    tipo:'sol',

    id:nave.proximoSolId++,

    x:nave.x,
    y:nave.y,

    raio:36,
    massa:1000,

    cor,

    brilho:45,

    nome:`Sol ${estado.sois.length+1}`,

    hp:CONFIG.hpSol,
    hpMax:CONFIG.hpSol,

    aliado:true,

    energia:100,
    constelacoes:[],

    criadoEm:Date.now()
  };

  estado.sois.push(sol);

  nave.quantidadeSoisCriados++;
}


/* =========================================================
   PLANETAS
   ========================================================= */

function soltarPlaneta(){

  const nave=estado.nave;

  const sol=
    encontrarSolMaisProximo(
      nave.x,nave.y,nave.id
    );

  if(!sol){

    return;
  }

  const idx=
    nave.proximoSigno%
    SIGNOS.length;

  const sg=SIGNOS[idx];

  nave.proximoSigno++;

  const dx=nave.x-sol.x;
  const dy=nave.y-sol.y;
  const actual=Math.hypot(dx,dy);
  const ang=actual>.001?Math.atan2(dy,dx):Math.atan2(nave.flashDir?.y||0,nave.flashDir?.x??1);
  const d=Math.max(actual,sol.raio+sg.raio+12);
  const px=sol.x+Math.cos(ang)*d,py=sol.y+Math.sin(ang)*d;

  const v=
    Math.sqrt(
      CONFIG.constanteGravitacional*
      sol.massa/d
    );

  const planeta={

    tipo:'planeta',
    ownerId:nave.id,

    id:Date.now()+Math.random(),

    nome:sg.nome,
    signo:sg.nome,

    elemento:sg.elemento,
    poder:sg.poder,

    solOrbitaId:sol.id,

    /* Sentido da órbita: alterna a cada troca de sistema. */
    sentidoOrbital:-1,
    trocaSistemaCooldown:CONFIG.tempoProtecaoTrocaSistema,
    solBloqueadoId:null,
    anguloTranslacao:0,
    anguloAnteriorTranslacao:null,

    x:px,
    y:py,

    vx:-Math.sin(ang)*v,
    vy:Math.cos(ang)*v,

    raio:sg.raio,
    massa:sg.massa,

    danoColisao:sg.dano,

    cor:sg.cor,
    brilho:sg.brilho,

    hp:CONFIG.hpPlaneta,
    hpMax:CONFIG.hpPlaneta,

    aliado:true,

    trilha:[],

    criadoEm:Date.now()
  };

  estado.planetas.push(planeta);

  verificarConstelacoes();
}



function contarElementosDoSol(solId){

  const resultado={
    Fogo:0,
    Terra:0,
    Ar:0,
    Água:0
  };

  estado.planetas.forEach(p=>{

    if(p.solOrbitaId===solId)
      resultado[p.elemento]++;

  });

  return resultado;
}


function verificarConstelacoes(){
  const totals=new Map(),solar=new Map(estado.sois.map(s=>[s.id,s]));
  for(const p of estado.planetas){
    const sun=solar.get(p.solOrbitaId);if(!sun||sun.ownerId!==p.ownerId)continue;
    let total=totals.get(sun.id);if(!total){total=Object.create(null);totals.set(sun.id,total);}
    total[p.elemento]=(total[p.elemento]||0)+1;
  }
  for(const sol of estado.sois){
    const c=totals.get(sol.id)||{};
    sol.constelacoes=['Fogo','Terra','Ar','Água'].filter(el=>c[el]>=3);
  }
}


function gerarAsteroide(){

  const a=Math.random()*Math.PI*2;

  const d=
    300+
    Math.random()*500;

  estado.asteroides.push({

    x:estado.nave.x+
      Math.cos(a)*d,

    y:estado.nave.y+
      Math.sin(a)*d,

    vx:(Math.random()-0.5)*0.5,
    vy:(Math.random()-0.5)*0.5,

    raio:10+Math.random()*10,

    vida:CONFIG.vidaAsteroide,
    maxVida:CONFIG.vidaAsteroide
  });
}


function gerarCometaInteligente(tipo='cometa'){
  const sat=tipo==='satelite',limite=sat?(opts.local?2:1):CONFIG.quantidadeMaxCometas;
  if(estado.asteroides.filter(a=>a.tipo===tipo).length>=limite)return;
  if(sat&&estado.asteroides.filter(a=>a.tipo!=='cometa').length>=ARENA_LIMITS.asteroids)return;

  const nave=estado.nave;
  const velocidade=Math.hypot(nave.vx,nave.vy);
  const angNave=velocidade>0.15
    ?Math.atan2(nave.vy,nave.vx)
    :Math.random()*Math.PI*2;

  /* O cometa nasce à frente da exploração,
     nunca em cima da nave e com uma pequena variação lateral. */
  const ang=angNave+(Math.random()-0.5)*0.9;
  const d=CONFIG.distanciaCometaMin+
    Math.random()*(CONFIG.distanciaCometaMax-CONFIG.distanciaCometaMin);
  const x=nave.x+Math.cos(ang)*d;
  const y=nave.y+Math.sin(ang)*d;

  /* Aponta para uma região próxima da rota da nave,
     criando encontros naturais em vez de objetos aleatórios. */
  const alvoX=nave.x+nave.vx*90+(Math.random()-0.5)*260;
  const alvoY=nave.y+nave.vy*90+(Math.random()-0.5)*260;
  const dx=alvoX-x,dy=alvoY-y,dist=Math.hypot(dx,dy)||1;
  const v=sat?.65+Math.random()*.7:CONFIG.velocidadeCometaMin+
    Math.random()*(CONFIG.velocidadeCometaMax-CONFIG.velocidadeCometaMin);

  estado.asteroides.push({
    tipo,
    x,y,
    vx:dx/dist*v,
    vy:dy/dist*v,
    raio:sat?14+Math.random()*4:7+Math.random()*5,
    vida:CONFIG.vidaAsteroide*1.15,
    maxVida:CONFIG.vidaAsteroide*1.15,
    anguloCauda:Math.atan2(dy,dx)
  });
}


function atualizarPlanetas(dt){
  // O índice reduz as buscas da órbita a no máximo os seis sóis do próprio jogador.
  const solares=new Map();
  for(const s of estado.sois){if(!solares.has(s.ownerId))solares.set(s.ownerId,[]);solares.get(s.ownerId).push(s);}
  estado.planetas.forEach(p=>{
    const meusSois=solares.get(p.ownerId)||[];

    /*
       TRANSFERÊNCIA ENTRE SISTEMAS
       ----------------------------
       O planeta NÃO troca de Sol apenas por estar mais perto.
       Ele troca somente quando atravessa uma das rotas orbitais
       desenhadas de OUTRO Sol (120 / 240 / 360).

       Ao entrar em uma nova rota:
       • troca apenas o vínculo solar;
       • conserva a velocidade que trouxe;
       • alterna o sentido orbital;
       • passa a ser curvado pelo novo Sol.

       Resultado: Sol A → Sol B → Sol A... criando naturalmente
       o efeito de engrenagem / órbita em 8.
    */
    if(p.sentidoOrbital!==-1 && p.sentidoOrbital!==1)
      p.sentidoOrbital=1;

    if(p.trocaSistemaCooldown>0)
      p.trocaSistemaCooldown-=dt;

    if(p.solBloqueadoId===undefined)
      p.solBloqueadoId=null;

    if(p.anguloTranslacao===undefined)
      p.anguloTranslacao=0;

    if(p.anguloAnteriorTranslacao===undefined)
      p.anguloAnteriorTranslacao=null;

    let solAtual=meusSois.find(
      s=>s.id===p.solOrbitaId
    );
    // Um vínculo ausente em saves antigos é recuperado pelo Sol mais próximo.
    if(!solAtual){
      solAtual=encontrarSolMaisProximo(p.x,p.y,p.ownerId);
      // Sem sol próprio, o planeta permanece em movimento livre, nunca é capturado pelo rival.
      p.solOrbitaId=solAtual?solAtual.id:null;p.solBloqueadoId=null;p.anguloTranslacao=0;p.anguloAnteriorTranslacao=null;
    }

    /*
       DECISÃO DE TRANSFERÊNCIA
       -------------------------
       O Sol abandonado fica bloqueado durante UMA translação
       completa no novo sistema. Assim o planeta não fica tentando
       voltar imediatamente para a órbita que acabou de abandonar.
       Depois de completar 360° no novo Sol, aquela órbita volta a
       ficar disponível para a próxima troca.
    */
    if(solAtual){
      const anguloAtual=Math.atan2(
        p.y-solAtual.y,
        p.x-solAtual.x
      );

      if(p.anguloAnteriorTranslacao!==null){
        let delta=anguloAtual-p.anguloAnteriorTranslacao;

        while(delta>Math.PI) delta-=Math.PI*2;
        while(delta<-Math.PI) delta+=Math.PI*2;

        p.anguloTranslacao+=Math.abs(delta);
      }

      p.anguloAnteriorTranslacao=anguloAtual;

      if(p.solBloqueadoId!==null && p.anguloTranslacao>=Math.PI*2){
        p.solBloqueadoId=null;
        p.anguloTranslacao=0;
        p.anguloAnteriorTranslacao=anguloAtual;
      }
    }

    let solRota=null;
    let distanciaRota=Infinity;
    const distanciaAtual=solAtual?distancia(p.x,p.y,solAtual.x,solAtual.y):Infinity;

    if(p.trocaSistemaCooldown<=0){
      meusSois.forEach(s=>{

        if(solAtual && s.id===solAtual.id)
          return;

        /* Não pode voltar para o Sol abandonado durante esta translação. */
        if(p.solBloqueadoId!==null && s.id===p.solBloqueadoId)
          return;

        const d=distancia(
          p.x,p.y,
          s.x,s.y
        );

        // Captura também por aproximação clara, inclusive se um Sol for
        // criado perto do planeta. A rota bloqueada continua indisponível.
        if(d<120+CONFIG.toleranciaTrajetoriaTroca && d<distanciaAtual*CONFIG.margemTrocaSistema){
          const erro=-1000+d;
          if(erro<distanciaRota){solRota=s;distanciaRota=erro;}
        }
        /* As mesmas três rotas orbitais visíveis no jogo. */
        [120,240,360].forEach(raio=>{
          const erro=Math.abs(d-raio);

          if(
            erro<=CONFIG.toleranciaTrajetoriaTroca &&
            erro<distanciaRota
          ){
            solRota=s;
            distanciaRota=erro;
          }
        });
      });
    }

    if(solRota){

      const velocidadeAntes=Math.hypot(p.vx,p.vy);

      /*
         A engrenagem troca o sentido a cada transferência.
         O módulo da velocidade é preservado para que não pareça
         um teletransporte de velocidade.
      */
      p.sentidoOrbital*=-1;

      /* O sistema abandonado fica indisponível por uma translação. */
      p.solBloqueadoId=solAtual ? solAtual.id : null;
      p.solOrbitaId=solRota.id;
      p.trocaSistemaCooldown=CONFIG.tempoProtecaoTrocaSistema;
      p.anguloTranslacao=0;
      p.anguloAnteriorTranslacao=Math.atan2(
        p.y-solRota.y,
        p.x-solRota.x
      );

      /*
         Apenas orientamos a componente tangencial para o novo Sol.
         O restante da inércia permanece no planeta.
      */
      const dx=solRota.x-p.x;
      const dy=solRota.y-p.y;
      const d=Math.hypot(dx,dy)||1;

      const tx=-dy/d*p.sentidoOrbital;
      const ty= dx/d*p.sentidoOrbital;

      if(velocidadeAntes>0){
        const tangencialAtual=p.vx*tx+p.vy*ty;
        const radialX=p.vx-tx*tangencialAtual;
        const radialY=p.vy-ty*tangencialAtual;
        const novaTangencial=Math.abs(tangencialAtual)||velocidadeAntes;

        p.vx=radialX+tx*novaTangencial;
        p.vy=radialY+ty*novaTangencial;
      }

    }

    /* O Sol atualmente vinculado passa a curvar a trajetória. */
    const sol=meusSois.find(
      s=>s.id===p.solOrbitaId
    );

    if(sol){

      const dx=sol.x-p.x;
      const dy=sol.y-p.y;
      const d=Math.hypot(dx,dy)||1;

      if(
        d>CONFIG.distanciaMinSeguranca &&
        d<CONFIG.distanciaMaxGravidade
      ){

        let mg=CONFIG.constanteGravitacional;

        if(
          estado.gravidadeAumentada &&
          estado.gravidadeAumentada.solId===sol.id
        ){
          mg*=CONFIG.gravidadeSolAumentada;
        }

        const f=mg*sol.massa/(d*d);

        p.vx+=(dx/d)*f;
        p.vy+=(dy/d)*f;

        /*
           Depois da troca, a órbita respeita o sentido alternado.
           Não recalculamos a velocidade inteira: apenas fazemos
           uma correção suave da tangente para a gravidade capturar
           o planeta no novo sentido.
        */
        if(p.trocaSistemaCooldown<=0){

          const velocidade=Math.max(
            Math.hypot(p.vx,p.vy),
            0.15
          );

          const tx=-dy/d*p.sentidoOrbital;
          const ty= dx/d*p.sentidoOrbital;

          const vxi=tx*velocidade;
          const vyi=ty*velocidade;

          p.vx+=(vxi-p.vx)*CONFIG.fatorTransicao;
          p.vy+=(vyi-p.vy)*CONFIG.fatorTransicao;
        }
      }
    }

    /* habilidade dos signos */
    if(p.signo==='Aquário'){
      p.vx*=1.0002;
      p.vy*=1.0002;
    }

    if(p.signo==='Libra'){
      p.vx*=0.9995;
      p.vy*=0.9995;
    }

    if(p.signo==='Peixes'){
      p.hp=Math.min(
        p.hpMax,
        p.hp+0.008
      );
    }

    p.x+=p.vx;
    p.y+=p.vy;

    p.vx*=0.9998;
    p.vy*=0.9998;

    /* trilha leve */
    if(estado.mostrarTrajetorias){

      p.trilha.push({
        x:p.x,
        y:p.y
      });

      if(p.trilha.length>CONFIG.tamanhoRastro){
        p.trilha.shift();
      }
    }
  });

}


// All network state is owned by the host. Clients send only controls, never HP/coordinates.
const palette=[
  {hex:'#42e6ff',name:'Ciano',hue:0},{hex:'#ff8553',name:'Laranja',hue:190},
  {hex:'#8dff65',name:'Lima',hue:278},{hex:'#f76cff',name:'Magenta',hue:105},
  {hex:'#ffdc55',name:'Dourado',hue:235},{hex:'#8e94ff',name:'Índigo',hue:63},
  {hex:'#ff5065',name:'Rubi',hue:155},{hex:'#e1f5ff',name:'Prata',hue:0}
];
const jugadores=new Map(),tokens=new Map();
const estado={nave:null,sois:[],planetas:[],asteroides:[],ouros:[],tiros:[],explosoes:[],flashes:[],heals:[],bombPickups:[],bombs:[],pulses:[],holes:[],portals:[],artefatoSol:null,artefatoBuracoNegro:null,fragmentoLaranja:null,mostrarTrajetorias:false,gravidadeAumentada:null};
let nextSun=1,nextItem=1,simTime=0,nextFarm=0,nextComet=0,nextSatellite=0,nextLoot=0,nextConstellations=0;
let atlasOrigin=null,atlasNext=0,atlasCache=null,atlasAt=-Infinity,atlasSignature='',atlasDetails=new Map();
function sunLimit(p){const n=Number(p?.nivel)||1;return n>=15?5:n>=11?4:3;}
function registerSun(s){
  s.atlasNumber=atlasNext++;
  if(!atlasOrigin)atlasOrigin={id:s.id,x:s.x,y:s.y};
  s.nome='Sol '+s.atlasNumber+' · '+(jugadores.get(s.ownerId)?.nome||'Piloto');
  atlasCache=null;
}
function restoreAtlas(data){
  const saved=data?.atlasOrigin;
  atlasOrigin=saved&&[saved.x,saved.y].every(Number.isFinite)&&Number.isSafeInteger(saved.id)?{id:saved.id,x:saved.x,y:saved.y}:null;
  atlasNext=Math.max(0,Number.isSafeInteger(data?.atlasNext)?data.atlasNext:0);
  const suns=estado.sois.slice().sort((a,b)=>a.id-b.id);
  // Saves anteriores não continham a origem de sóis já destruídos.
  if(!atlasOrigin&&suns.length){atlasOrigin={id:suns[0].id,x:suns[0].x,y:suns[0].y};atlasNext=0;for(const star of suns)delete star.atlasNumber;}
  const known=new Set();for(const star of suns){if(Number.isSafeInteger(star.atlasNumber)&&star.atlasNumber>=0&&!known.has(star.atlasNumber)){known.add(star.atlasNumber);atlasNext=Math.max(atlasNext,star.atlasNumber+1);}else delete star.atlasNumber;}
  for(const star of suns){if(!Number.isSafeInteger(star.atlasNumber))registerSun(star);else star.nome='Sol '+star.atlasNumber+' · '+(jugadores.get(star.ownerId)?.nome||'Piloto');}
  atlasCache=null;atlasAt=-Infinity;atlasDetails.clear();
}
function atlasSnapshot(){
  const signature=nextSun+':'+estado.sois.length;
  if(atlasCache&&atlasSignature===signature&&simTime<atlasAt)return atlasCache;
  atlasSignature=signature;atlasAt=simTime+1200;
  const counts=new Map();for(const pl of estado.planetas)counts.set(pl.solOrbitaId,(counts.get(pl.solOrbitaId)||0)+1);
  const stars=estado.sois.map(s=>[s.id,s.atlasNumber??s.id-1,s.ownerId,Math.round(s.x),Math.round(s.y),Math.round(100*clamp(s.hp/(s.hpMax||CONFIG.hpSol),0,1)),counts.get(s.id)||0]);
  stars.sort((a,b)=>a[1]-b[1]);atlasDetails.clear();
  return atlasCache={origin:atlasOrigin,stars};
}
function atlasDetail(p){
  if(!Number.isSafeInteger(p.atlasSun))return null;
  const sun=estado.sois.find(s=>s.id===p.atlasSun);if(!sun)return null;
  if(atlasDetails.has(sun.id))return atlasDetails.get(sun.id);
  const detail={id:sun.id,planets:estado.planetas.filter(q=>q.solOrbitaId===sun.id).map(q=>[q.id,Math.round(q.x-sun.x),Math.round(q.y-sun.y),Math.round(q.raio),q.cor,Math.round(clamp(q.hp/(q.hpMax||100),0,1)*100),q.nome])};
  atlasDetails.set(sun.id,detail);return detail;
}
const now=()=>opts.local?simTime:opts.now?opts.now():Date.now();
const collapseCandidates=new Map();
const token=()=>opts.token?opts.token():globalThis.crypto.randomUUID();
const maxPlayers=8;
const ARENA_LIMITS={asteroids:16,nearAsteroids:2,comets:1,gold:24,shots:120,explosions:16,flashes:12,heals:16,pulses:8};
const contactCooldown=new Map();
const CONTACT_MS=360;
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function closeEnough(a,b,r){const dx=a.x-b.x,dy=a.y-b.y;return dx*dx+dy*dy<r*r;}
function collectGold(p,owner,r){if(!estado.ouros.length)return;for(let i=estado.ouros.length-1;i>=0;i--){const o=estado.ouros[i];if(closeEnough(p,o,r)){owner.ouro+=o.valor;estado.ouros.splice(i,1);}}}
function alive(){return [...jugadores.values()].filter(p=>!p.morto);}
function setNave(p){estado.nave=p;}
function normalizeTactical(p){
  const q=p.parked;
  p.parked=q&&[q.x,q.y,q.vida,q.vidaMax,q.escala,q.temperatura].every(Number.isFinite)&&q.vida>0&&q.vidaMax>0&&(p.pilot||p.morto)?{x:q.x,y:q.y,vida:clamp(q.vida,1,q.vidaMax),vidaMax:q.vidaMax,modelo:shipModel(q.modelo),escala:clamp(q.escala,80,180),temperatura:clamp(q.temperatura,0,100)}:null;
  p.medkits=Array.isArray(p.medkits)?p.medkits.filter(v=>Number.isFinite(v)&&v>0).slice(0,TACTICAL.stockMax).map(v=>Math.min(v,CONFIG.hpNave)):EMPTY_MEDKITS;
  p.bombStock=clamp(Math.floor(Number(p.bombStock)||0),0,BOMB.stock);
  p.suitHP=Number.isFinite(p.suitHP)?clamp(p.suitHP,1,SURV.hp):SURV.hp;
}
function healPlayer(p){
  if((p.bot&&p.pilot)||p.morto||p.capturedBy||!p.medkits?.length||p.vida>=p.vidaMax)return false;
  p.vida=Math.min(p.vidaMax,p.vida+p.medkits[0]);p.medkits=p.medkits.slice(1);return true;
}
function voluntaryEject(p){
  if(p.pilot||p.morto||p.parked||p.vida<=0||p.capturedBy||inHostileHole(p))return false;
  clearSpecial(p);p.parked={x:p.x,y:p.y,vida:p.vida,vidaMax:p.vidaMax,modelo:p.modelo,escala:p.escala,temperatura:p.temperatura};
  const d=inputDirection(p);
  p.pilot=true;p.oxygen=SURV.oxygen;p.vida=clamp(p.suitHP??SURV.hp,1,SURV.hp);p.vidaMax=SURV.hp;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.pilotFacing=d.x<0?-1:1;p.pilotAngle=Math.atan2(d.y,d.x);p.pilotDeathReason=null;p.turboLigado=false;p.magnetismoSol=false;p.temperatura=0;p.x+=d.x*38;p.y+=d.y*38;p.vx*=.24;p.vy*=.24;
  return true;
}
function restoreParked(p){
  const q=p.parked;if(!q)return false;
  Object.assign(p,{x:q.x,y:q.y,vida:q.vida,vidaMax:q.vidaMax,modelo:q.modelo,escala:q.escala,temperatura:q.temperatura,parked:null,pilot:false,oxygen:0,pilotFire:0,pilotDash:0,pilotDashMove:0,pilotDeathReason:null,vx:0,vy:0,turboLigado:false,magnetismoSol:false});
  return true;
}
function returnShip(p){
  if(!p.pilot||p.morto||p.capturedBy||inHostileHole(p)||!p.parked||dist(p,p.parked)>TACTICAL.returnRange)return false;
  p.suitHP=clamp(p.vida,1,SURV.hp);return restoreParked(p);
}
const BOT_EJECTION_HP=35,BOT_EJECTION_OXYGEN=12000,BOT_RESPAWN_DELAY=5000;
function spawn(p){
  clearSpecial(p);
  p.botEscape=false;p.respawnAt=0;p.botThreatId=null;p.botPursueUntil=0;p.botOrder=null;p.botRush=false;
  const parked=p.parked;
  const others=alive().filter(q=>q!==p), threats=[...others,...estado.planetas.filter(q=>q.ownerId!==p.id)];
  const sun=estado.sois.filter(q=>q.ownerId===p.id).at(-1);
  const anchor=sun||others[0]||{x:0,y:0};
  const safe=CONFIG.respawnDistancia;
  let best=null,bestScore=-Infinity;
  for(let i=0;i<32;i++){
    const angle=i*Math.PI*2/32, r=sun?sun.raio+110:threats.length?safe+140:120;
    const v={x:anchor.x+Math.cos(angle)*r,y:anchor.y+Math.sin(angle)*r};
    const score=threats.reduce((m,q)=>Math.min(m,dist(q,v)),Infinity);
    if(!best||score>bestScore){best=v;bestScore=score;}
  }
  // With no own sun, even a crowded or scattered arena has a guaranteed safe point.
  if(!sun&&bestScore<safe){best={x:Math.max(anchor.x,...threats.map(q=>q.x))+safe+140,y:anchor.y};}
  p.x=best.x;p.y=best.y;
  p.pilot=false;p.oxygen=0;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.pilotFacing=1;p.pilotAngle=0;p.pilotDeathReason=null;p.vx=p.vy=0;p.vida=p.vidaMax=CONFIG.hpNave;p.temperatura=0;p.turboLigado=false;p.turboBloqueado=0;p.lentidao=0;p.invulneravel=4000;p.capturedBy=null;p.morto=false;p.input={x:0,y:0,turbo:false};p.magnetismoSol=false;p.shotCd=0;
  p.warpRestante=0;p.suitHP=SURV.hp;p.medkits=p.medkits||EMPTY_MEDKITS;p.bombStock=clamp(Math.floor(Number(p.bombStock)||0),0,BOMB.stock);p.parked=parked||null;
  if(parked)restoreParked(p);
  estado.tiros=estado.tiros.filter(t=>t.targetId!==p.id);
}
function reportedEndpoint(value){
  const m=String(value||'').match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/);if(!m)return '';
  const n=m[1].split('.').map(Number),port=Number(m[2]);if(n.some(v=>v>255)||port<1024||port>65535||!(n[0]===10||n[0]===172&&n[1]>=16&&n[1]<=31||n[0]===192&&n[1]===168||n[0]===169&&n[1]===254))return '';
  return n.join('.')+':'+port;
}
function roomAddresses(){return [...new Set([...jugadores.values()].map(p=>p.roomAddress).filter(Boolean))].slice(0,8);}
function join(body={}){
  if(body.gameplayVersion!==30)return {error:'Atualize o jogo para V30 antes de entrar na sala.'};
  if(jugadores.size>=maxPlayers)return {error:'Sala cheia (8 jogadores).'};
  const color=palette.find(c=>![...jugadores.values()].some(p=>p.cor===c.hex));
  if(!color)return {error:'Não há cor disponível.'};
  const id=token().slice(0,12),secret=token();
  let nome=String(body.nome||'Piloto').trim().replace(/[\x00-\x1f\x7f]/g,'').slice(0,18)||'Piloto';
  if([...jugadores.values()].some(p=>p.nome===nome))nome=nome.slice(0,13)+' '+id.slice(0,4);
  const p={id,nome,pilotSpecies:pilotSpecies(body.pilotSpecies),cor:color.hex,corNome:color.name,hue:color.hue,modelo:shipModel(body.modelo),escala:clamp(Number(body.escala)||115,80,180),x:0,y:0,vx:0,vy:0,vida:CONFIG.hpNave,vidaMax:CONFIG.hpNave,temperatura:0,poder:100,ouro:0,xp:0,nivel:1,proximoSigno:0,quantidadeSoisCriados:0,solRefunds:0,proximoSolId:1,temArtefatoSol:false,temArtefatoBuracoNegro:false,gravityUnlocked:false,velocidadeBonus:0,defesaBonus:0,danoBonus:0,magnetismoSol:false,turboLigado:false,habilidadesAvisadas:{},flashRestante:0,pulseRestante:0,flashDir:{x:1,y:0},score:0,mortes:0,lastSeen:now(),lastSeq:0,input:{x:0,y:0,turbo:false}};
  normalizeSpecial(p);setModuleLoadouts(p,body.moduleLoadouts);p.roomAddress=reportedEndpoint(body.roomAddress);jugadores.set(id,p);tokens.set(secret,id);spawn(p);
  return {id,token:secret,cor:p.cor,corNome:p.corNome,snapshot:body.compact===1?compactSnapshot(p):snapshot(p)};
}
function findToken(t){return jugadores.get(tokens.get(t));}
function removePlayer(p){
  if(!p)return;
  for(const h of estado.holes.filter(h=>h.ownerId===p.id))releaseHole(h,false);
  if(p.capturedBy)p.capturedBy=null;
  for(const [t,id] of tokens)if(id===p.id)tokens.delete(t);
  jugadores.delete(p.id);atlasCache=null;estado.sois=estado.sois.filter(s=>s.ownerId!==p.id);estado.planetas=estado.planetas.filter(q=>q.ownerId!==p.id);estado.tiros=estado.tiros.filter(t=>t.ownerId!==p.id);estado.portals=estado.portals.filter(q=>q.ownerId!==p.id);estado.pulses=estado.pulses.filter(q=>q.ownerId!==p.id);estado.bombs=estado.bombs.filter(q=>q.ownerId!==p.id);
  if(!jugadores.size){atlasOrigin=null;atlasNext=0;atlasCache=null;atlasDetails.clear();}
}
function leave(body={}){const p=findToken(body.token);if(p)removePlayer(p);return {ok:true};}
function info(){return {protocol:2,arenaVersion:11,gameplayVersion:30,atlasVersion:1,roomAddresses:roomAddresses(),name:opts.name||'PLANETA • Sala Wi-Fi',count:jugadores.size,max:maxPlayers,players:[...jugadores.values()].map(publicPlayer)};}
function publicPlayer(p){return {id:p.id,nome:p.nome,cor:p.cor,corNome:p.corNome,hue:p.hue,modelo:p.modelo,escala:p.escala,x:p.x,y:p.y,vx:p.vx,vy:p.vy,vida:p.vida,morto:p.morto,captured:!!p.capturedBy,score:p.score,mortes:p.mortes,turboLigado:p.turboLigado,magnetismoSol:p.magnetismoSol,vidaMax:p.vidaMax,nivel:p.nivel,invulneravel:p.invulneravel,pilot:!!p.pilot,pilotFire:p.pilot?Math.ceil((p.pilotFire||0)/80)*80:0,pilotDash:p.pilot?Math.ceil((p.pilotDash||0)/100)*100:0,pilotFacing:p.pilot?p.pilotFacing||1:1,pilotAngle:p.pilot?Math.round((p.pilotAngle||0)*20)/20:0,pilotSpecies:pilotSpecies(p.pilotSpecies)};}
function xpNeed(level){return CONFIG.xpPorNivel+25*(level-1);}
const PILOT_SPECIES=['piloto','reptiliano','cefalopode','insetoide'];
function pilotSpecies(k){return PILOT_SPECIES.includes(k)?k:'piloto';}
function salvoCount(level){return level>=15?4:level>=10?3:level>=5?2:1;}
function pilotDamage(level){return (SURV.damage+(clamp(Math.floor(Number(level)||1),1,15)-1)*.5)*salvoCount(level);}
function xp(p,n){if(!p)return;if(timed&&Number.isFinite(n)&&n>0)p.matchXP=Math.min(1e9,(p.matchXP||0)+Math.floor(n));if(!p.bot&&!p.pilot&&Object.prototype.hasOwnProperty.call(SHIPS,p.modelo)&&Number.isFinite(n)&&n>0){p.masteryEarned={...p.masteryEarned,[p.modelo]:Math.min(1e9,(p.masteryEarned?.[p.modelo]||0)+Math.floor(n))};}if(p.nivel>=CONFIG.nivelMax)return;p.xp+=n;while(p.nivel<CONFIG.nivelMax&&p.xp>=xpNeed(p.nivel)){p.xp-=xpNeed(p.nivel);p.nivel++;p.danoBonus=(p.nivel-1)*.5;if(p.nivel%4===0)p.defesaBonus+=3;if(p.nivel%5===0)p.velocidadeBonus+=.05;}if(p.nivel>=CONFIG.nivelMax)p.xp=0;}
function explosion(x,y){if(estado.explosoes.length<ARENA_LIMITS.explosions)estado.explosoes.push({x,y,raio:5,raioMax:42,alfa:1,tempo:420});}
function streak(x,y,nx,ny,cor){if(estado.flashes.length<ARENA_LIMITS.flashes)estado.flashes.push({x,y,nx,ny,cor,tempo:300,max:300});}
function endPilot(p,reason){
  if(p.morto)return;
  p.pilot=false;p.oxygen=0;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.pilotDeathReason=reason;p.vida=0;p.capturedBy=null;p.morto=true;p.respawnAt=simTime+(p.bot?BOT_RESPAWN_DELAY:2500);if(p.bot){p.botEscape=false;explosion(p.x,p.y);}p.turboLigado=false;p.input={x:0,y:0,turbo:false};p.vx=p.vy=0;
}
function ejectPilot(p,by){
  clearSpecial(p);
  p.pilot=true;p.oxygen=SURV.oxygen;p.vida=clamp(p.suitHP??SURV.hp,1,SURV.hp);p.vidaMax=SURV.hp;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.pilotFacing=p.vx<0?-1:1;p.pilotAngle=Math.atan2(p.vy,p.vx);p.pilotDeathReason=null;p.mortes++;p.invulneravel=2500;p.turboLigado=false;p.magnetismoSol=false;p.temperatura=0;p.flashRestante=0;p.shotCd=0;p.vx*=.24;p.vy*=.24;p.pulseRestante=Math.max(p.pulseRestante,1000);
  if(p.bot){p.botEscape=true;p.vida=p.vidaMax=BOT_EJECTION_HP;p.oxygen=BOT_EJECTION_OXYGEN;p.invulneravel=450;p.medkits=[];p.shotCd=0;p.botGoal=null;}
  explosion(p.x,p.y);
  // Two salvage coins dropped in reachable positions. Rebuild costs at least five.
  for(let i=0;i<2&&estado.ouros.length<ARENA_LIMITS.gold;i++){const a=p.pilotAngle+(i?-.95:1.2),r=i?105:72;estado.ouros.push({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r,valor:1,tempo:60000});}
  const killer=jugadores.get(by);if(killer&&killer!==p){killer.score++;xp(killer,55);}
}
function rebuildPilot(p,model,wallet,owned,seq){
  if(p.bot||!p.pilot||p.morto||p.capturedBy||p.oxygen<=0||!Object.prototype.hasOwnProperty.call(SHIPS,model))return false;
  const cost=SURV.rebuild+(owned===true?0:SHIP_PRICE[model]);
  if(!Number.isSafeInteger(wallet)||wallet<cost||wallet>1000000000)return false;
  const old=p.parked;p.parked=null;/* No public explosion or coordinates: the old ship was private. */
  if(old)p.parkedDestroyed=(p.parkedDestroyed||0)+1;
  p.suitHP=clamp(p.vida,1,SURV.hp);p.pilot=false;p.oxygen=0;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.pilotDeathReason=null;p.modelo=model;p.vidaMax=CONFIG.hpNave;p.vida=CONFIG.hpNave;p.vx=p.vy=0;p.invulneravel=3000;p.temperatura=0;p.turboLigado=false;p.magnetismoSol=false;p.shotCd=0;p.recoverySeq=seq||0;p.recoveryCost=cost;
  streak(p.x,p.y,p.x,p.y,'#75faff');return true;
}
function hurt(p,d,by){
  if(!p||p.morto||p.capturedBy||p.invulneravel>0||inHostileHole(p))return;
  p.vida=Math.max(0,p.vida-d*Math.max(.2,1-p.defesaBonus/100));
  if(p.bot&&!p.pilot&&by&&by!==p.id&&jugadores.has(by)){if(p.botThreatId!==by)p.thinkAt=0;p.botThreatId=by;p.botPursueUntil=simTime+18000;}
  if(p.vida===0){if(p.pilot)endPilot(p,'traje');else ejectPilot(p,by);}
}
function rockReward(a){return (a.tipo==='cometa'||a.tipo==='satelite')?10:clamp(3+Math.floor(((Number(a.raio)||10)-10)/2),3,8);}
function planetReward(q){return clamp(5+Math.floor(Math.max(0,(Number(q.raio)||10)-10)/4),5,10);}
function lootAt(a,owner){
  const p=jugadores.get(owner);xp(p,CONFIG.xpPorAsteroide);
  const value=rockReward(a);if(estado.ouros.length<ARENA_LIMITS.gold)estado.ouros.push({x:a.x,y:a.y,valor:value,tempo:30000});else if(p)p.ouro+=value;
  if(estado.heals.length<ARENA_LIMITS.heals&&Math.random()<CONFIG.chanceCura)estado.heals.push({id:nextItem++,x:a.x+12,y:a.y-12,tempo:35000,valor:CONFIG.curaDrop});
  if(estado.bombPickups.length<BOMB.pickupCap&&Math.random()<BOMB.dropChance)estado.bombPickups.push({id:nextItem++,x:a.x-15,y:a.y+15,tempo:35000});
  const r=Math.random();
  if(r<.46&&!estado.artefatoSol)estado.artefatoSol={x:a.x,y:a.y,tempo:70000};
  else if(r<.9&&!estado.artefatoBuracoNegro)estado.artefatoBuracoNegro={x:a.x,y:a.y,tempo:70000};
  else if(!estado.fragmentoLaranja)estado.fragmentoLaranja={x:a.x,y:a.y,tempo:25000};
  explosion(a.x,a.y);
}
function getHole(p){return estado.holes.find(h=>h.ownerId===p.id);}
function inHostileHole(p){return estado.holes.some(h=>h.ownerId!==p.id&&dist(h,p)<=350+h.raio*1.5);}
function inputDirection(p){const d=unitDirection(p.input);if(d&&Math.hypot(p.input.x,p.input.y)>.05)return d;const v=unitDirection({x:p.vx,y:p.vy});if(v&&Math.hypot(p.vx,p.vy)>.05)return v;return unitDirection(p.flashDir)||{x:1,y:0};}
function shoot(p,targetType,targetId){
  if(p.shotCd>0)return;
  let targets;
  if(targetType==='inimigo'){
    const q=jugadores.get(targetId);
    targets=q&&q.id!==p.id&&!q.morto&&!q.capturedBy?[q]:alive().filter(q=>q.id!==p.id&&!q.capturedBy);
  }else targets=estado.asteroides;
  const wave=isSonic(p),range=p.pilot?SURV.shotRange:wave?sonicRange():CONFIG.alcanceTiro;let alvo=null,min=range;for(const q of targets){const d=dist(p,q);if(d<min){min=d;alvo=q;}}
  // If no ship is in range and there is no valid lock, a hostile planet can be targeted.
  if(!alvo&&targetType==='inimigo'&&!jugadores.has(targetId)){alvo=nearest(estado.planetas.filter(q=>q.ownerId!==p.id),p,range)||nearest(estado.sois.filter(q=>q.ownerId!==p.id),p,range);}
  if(!alvo||estado.tiros.length>=ARENA_LIMITS.shots)return;
  const dx=alvo.x-p.x,dy=alvo.y-p.y,d=Math.hypot(dx,dy)||1,count=salvoCount(p.nivel);
  // One authoritative salvo, 1–4 parallel pellets rendered by clients. Fixed damage at launch.
  estado.tiros.push({id:nextItem++,ownerId:p.id,tipoAlvo:targetType,targetId:targetType==='inimigo'&&jugadores.has(alvo.id)?alvo.id:null,x:p.x+(p.pilot?dx/d*14:0),y:p.y+(p.pilot?dy/d*14:0),pilotShot:!!p.pilot,vx:dx/d*CONFIG.velocidadeTiro,vy:dy/d*CONFIG.velocidadeTiro,vida:p.pilot?42:CONFIG.vidaTiro*(wave?SONIC.range:1),cor:p.cor,count,wave,polarity:p.sonicPolarity===1?1:-1,damage:p.pilot?pilotDamage(p.nivel):shipWeaponDamage(p)*(wave?SONIC.damage:1)*specialCharge(p,p.modelo,wave)});
  if(p.pilot){p.pilotFire=300;p.pilotFacing=dx<0?-1:1;p.pilotAngle=Math.atan2(dy,dx);}
  p.shotCd=p.pilot?240:180/moduleMultiplier(activeModules(p).rate)+Math.max(-50,Math.min(0,p.shotCd||0));
}
function throwBomb(p,direction){
  if(!p||p.morto||p.capturedBy||inHostileHole(p)||!p.bombStock||estado.bombs.length>=BOMB.activeCap||estado.bombs.some(b=>b.ownerId===p.id&&b.phase===0))return false;
  const dx=Number(direction?.x),dy=Number(direction?.y),mag=Math.hypot(dx,dy);
  if(!Number.isFinite(mag)||mag<.05)return false;
  const dist=BOMB.minRange+(BOMB.range-BOMB.minRange)*clamp(mag,0,1),level=clamp(Math.floor(Number(p.nivel)||1),1,15);
  p.bombStock--;estado.bombs.push({id:nextItem++,ownerId:p.id,sx:p.x,sy:p.y,x:p.x+dx/mag*dist,y:p.y+dy/mag*dist,tempo:BOMB.flight,phase:0,raio:135+5*level,implosion:level>=12,damage:60+25*(level-1)});
  return true;
}
function stepBombs(dt){
  for(const b of estado.bombs){
    b.tempo-=dt;if(b.tempo>1e-7||b.phase!==0)continue;
    b.phase=1;b.tempo=BOMB.burst;
    const owner=jugadores.get(b.ownerId);if(!owner)continue;
    for(const q of jugadores.values()){
      if(q===owner||q.morto||q.capturedBy||q.invulneravel>0||inHostileHole(q)||!closeEnough(b,q,b.raio))continue;
      const damage=b.damage*(1-.35*clamp(dist(b,q)/b.raio,0,1));
      if(b.implosion&&q.pilot){streak(q.x,q.y,b.x,b.y,'#b78aff');endPilot(q,'implosao');owner.score++;xp(owner,55);}
      else{hurt(q,damage,owner.id);if(b.implosion&&!q.morto){const d=dist(b,q)||1;q.vx+=(b.x-q.x)/d*3;q.vy+=(b.y-q.y)/d*3;}}
    }
    // No damage to own ship, own planets, or own suns. Bombs cannot alter orbital physics.
    for(let i=estado.asteroides.length-1;i>=0;i--){const a=estado.asteroides[i];if(!closeEnough(b,a,b.raio))continue;a.vida-=b.damage;if(a.vida<=0){estado.asteroides.splice(i,1);lootAt(a,owner.id);}}
  }
  estado.bombs=estado.bombs.filter(b=>b.tempo>0);
}
function pulse(p){
  if(p.pilot||p.nivel<15||p.pulseRestante>0||inHostileHole(p)||estado.pulses.length>=ARENA_LIMITS.pulses)return;
  p.pulseRestante=CONFIG.pulsoRecarga;
  estado.pulses.push({id:nextItem++,ownerId:p.id,x:p.x,y:p.y,raio:0,tempo:CONFIG.pulsoDuracao,max:CONFIG.pulsoDuracao,range:shipSpec(p).radius,damage:shipWeaponDamage(p),hit:new Map()});
}
function stepPulses(dt){
  if(!estado.pulses.length)return;
  const survivors=[];
  for(const w of estado.pulses){
    const p=jugadores.get(w.ownerId);if(!p)continue;
    const before=w.tempo,old=w.raio;w.tempo=Math.max(0,w.tempo-dt);w.raio=w.range*(1-Math.abs(w.tempo/w.max*2-1));
    const mid=w.max/2,legs=[];
    if(before>mid)legs.push([1,old,w.tempo>=mid?w.raio:w.range]);
    if(w.tempo<=mid)legs.push([2,before>=mid?w.range:old,w.raio]);
    const hit=(q,r)=>{let mask=w.hit.get(q)||0,n=0;const d=dist(w,q);for(const [bit,a,b] of legs){if(!(mask&bit)&&d+r>=Math.min(a,b)&&d-r<=Math.max(a,b)&&d<=w.range+r){mask|=bit;n++;}}if(n)w.hit.set(q,mask);return n;};
    const damage=q=>w.damage*(.75-.4*clamp(dist(w,q)/w.range,0,1));
    for(const q of jugadores.values())if(q!==p&&!q.morto&&!q.capturedBy){const n=hit(q,19);if(n)hurt(q,damage(q)*n,p.id);}
    for(let i=estado.asteroides.length-1;i>=0;i--){const a=estado.asteroides[i];const n=hit(a,a.raio);if(n){a.vida-=damage(a)*n;if(a.vida<=0){estado.asteroides.splice(i,1);lootAt(a,p.id);}}}
    for(let i=estado.planetas.length-1;i>=0;i--){const q=estado.planetas[i];const n=q.ownerId!==p.id?hit(q,q.raio):0;if(n){q.hp-=damage(q)*n;if(q.hp<=0){estado.planetas.splice(i,1);planetDestroyed(q,p.id);xp(p,35);explosion(q.x,q.y);}}}
    for(const q of [...estado.sois])if(q.ownerId!==p.id){const n=hit(q,q.raio);if(n){q.hp-=damage(q)*n;if(q.hp<=0)removeSun(q);}}
    if(w.tempo>0)survivors.push(w);
  }
  estado.pulses=survivors;
}
function ownSuns(p){return estado.sois.filter(s=>s.ownerId===p.id);}
function sunNear(p){let found=null,near=CONFIG.removeRange;for(const s of estado.sois){if(s.ownerId!==p.id)continue;const d=dist(p,s);if(d<=near){near=d;found=s;}}return found;}
function removeSun(s,refund=false){
  if(!estado.sois.includes(s))return;
  estado.sois=estado.sois.filter(q=>q!==s);atlasCache=null;
  const owner=jugadores.get(s.ownerId);
  if(refund&&owner)owner.solRefunds=Math.min(5,(owner.solRefunds||0)+1);
  for(const q of [...estado.planetas,...estado.holes.flatMap(h=>h.planets)])if(q.solOrbitaId===s.id){q.solOrbitaId=null;q.solBloqueadoId=null;q.anguloAnteriorTranslacao=null;q.anguloTranslacao=0;}
  if(estado.gravidadeAumentada?.solId===s.id)estado.gravidadeAumentada=null;
  explosion(s.x,s.y);
}
function planetDestroyed(q,attacker){
  const victor=jugadores.get(attacker);if(victor&&attacker!==q.ownerId)victor.ouro+=planetReward(q);
  if(q.solOrbitaId!=null)collapseCandidates.set(q.solOrbitaId,attacker);
}
function collapseEmptySystems(){
  if(!collapseCandidates.size)return;
  const occupied=new Set([...estado.planetas,...estado.holes.flatMap(h=>h.planets)].map(q=>q.solOrbitaId));
  for(const [id,attacker] of collapseCandidates){
    if(occupied.has(id))continue;
    const sun=estado.sois.find(q=>q.id===id);if(!sun)continue;
    if(attacker!==sun.ownerId)xp(jugadores.get(attacker),70);
    removeSun(sun);
  }
  collapseCandidates.clear();
}
function makeSun(p){
  const count=ownSuns(p).length;
  if(count>=sunLimit(p)||estado.sois.length>=maxPlayers*5||count>0&&!p.temArtefatoSol&&!p.solRefunds)return;
  setNave(p);p.proximoSolId=nextSun;colocarSolAqui();nextSun=p.proximoSolId;
  const s=estado.sois[estado.sois.length-1];s.ownerId=p.id;registerSun(s);
  if(p.solRefunds>0)p.solRefunds--;else if(count>0)p.temArtefatoSol=false;
}
function makePlanet(p){
  if(!estado.sois.some(s=>s.ownerId===p.id)||estado.planetas.length>=128||estado.planetas.filter(q=>q.ownerId===p.id).length>=16||simTime<(p.dropCd||0))return;
  setNave(p);const n=estado.planetas.length;soltarPlaneta();if(estado.planetas.length>n){const q=estado.planetas.at(-1);q.id=nextItem++;q.ownerId=p.id;p.dropCd=simTime+350;}
}
function startHole(p){
  const old=getHole(p);if(old){if(old.fase!=='singularidade')releaseHole(old,false);return;}
  if(!p.temArtefatoBuracoNegro)return;
  p.temArtefatoBuracoNegro=false;p.poder=0;estado.holes.push({id:nextItem++,ownerId:p.id,x:p.x,y:p.y,raio:12,fase:'crescendo',tempo:15000,colapso:0,captured:[],planets:[]});
}
function releaseHole(h,warp){
  const a=Math.random()*Math.PI*2,d=80000+Math.random()*40000;
  const dest=warp?{x:h.x+Math.cos(a)*d,y:h.y+Math.sin(a)*d,raio:54}:{x:h.x,y:h.y,raio:48};
  if(warp){estado.portals=estado.portals.filter(p=>p.ownerId!==h.ownerId);estado.portals.push({id:nextItem++,ownerId:h.ownerId,entrada:{x:h.x,y:h.y,raio:48},saida:dest,angulo:a,usado:false});}
  for(const id of h.captured){
    const p=jugadores.get(id);if(!p||p.capturedBy!==h.id)continue;const t=a+(Math.random()-.5),r=130+Math.random()*100;
    p.x=dest.x+Math.cos(t)*r;p.y=dest.y+Math.sin(t)*r;p.capturedBy=null;p.vx=Math.cos(t)*2;p.vy=Math.sin(t)*2;p.invulneravel=900;p.input={x:0,y:0,turbo:false};
  }
  for(const q of h.planets){
    if(!jugadores.has(q.ownerId))continue;const t=a+(Math.random()-.5),r=140+Math.random()*130;q.x=dest.x+Math.cos(t)*r;q.y=dest.y+Math.sin(t)*r;q.vx=Math.cos(t)*3;q.vy=Math.sin(t)*3;q.trilha=[];q.solOrbitaId=null;q.solBloqueadoId=null;q.anguloAnteriorTranslacao=null;q.anguloTranslacao=0;q.trocaSistemaCooldown=1800;estado.planetas.push(q);
  }
  estado.holes=estado.holes.filter(b=>b!==h);
}
function unitDirection(d){
  const x=Number(d?.x),y=Number(d?.y),m=Math.hypot(x,y);
  return Number.isFinite(m)&&m>.001?{x:x/m,y:y/m}:null;
}
function performFlash(p,requested){
  if(p.morto||p.capturedBy||inHostileHole(p)||(p.flashRestante||0)>0)return false;
  const d=unitDirection(requested)||unitDirection(inputDirection(p))||{x:1,y:0},x=p.x,y=p.y;
  p.flashRestante=CONFIG.flashRecarga;p.flashSerial=(p.flashSerial||0)+1;p.flashDir=d;
  // Keep existing inertia except the component opposing the selected jump.
  const against=p.vx*d.x+p.vy*d.y;if(against<0){p.vx-=against*d.x;p.vy-=against*d.y;}
  if(p.pilot){
    p.pilotDash=400;p.pilotDashMove=SURV.dashTime;p.pilotDashX=d.x;p.pilotDashY=d.y;p.pilotFacing=d.x<0?-1:1;p.pilotAngle=Math.atan2(d.y,d.x);
    p.x+=d.x*SURV.dashStart;p.y+=d.y*SURV.dashStart;streak(x,y,x+d.x*SURV.dash,y+d.y*SURV.dash,p.cor);
  }else{p.x+=d.x*MOBILITY.flash;p.y+=d.y*MOBILITY.flash;streak(x,y,p.x,p.y,p.cor);}
  return true;
}
function warpPlayer(p){
  if((p.warpRestante||0)>0||p.morto||p.capturedBy||inHostileHole(p))return false;
  const w=estado.portals.find(w=>w.ownerId===p.id&&(dist(p,w.entrada)<=MOBILITY.warpRange||dist(p,w.saida)<=MOBILITY.warpRange));
  if(!w)return false;const fromWhite=dist(p,w.saida)<=MOBILITY.warpRange;
  const dest=fromWhite?w.entrada:w.saida,angle=w.angulo+(fromWhite?0:Math.PI),offset=92;
  p.x=dest.x+Math.cos(angle)*offset;p.y=dest.y+Math.sin(angle)*offset;
  p.vx=p.vy=0;p.pilotDashMove=0;p.pilotDash=0;p.warpRestante=MOBILITY.warpCooldown;
  p.invulneravel=Math.max(p.invulneravel||0,1200);p.input={x:0,y:0,turbo:false};p.turboLigado=false;
  streak(p.x,p.y,dest.x,dest.y,'#e9fdff');return true;
}
function activateShipSpecial(p){
 const model=p.modelo,s=SHIP_SPECIALS[model];if(!s||p.pilot||p.morto||p.capturedBy||inHostileHole(p)||p.specialCd>0)return false;
 switch(model){
  case 'classic':if(Math.hypot(p.vx,p.vy)<.1)return false;p.vx*=.25;p.vy*=.25;break;
  case 'hd':if(p.temperatura<=0&&p.turboBloqueado<=0)return false;p.temperatura=Math.max(0,p.temperatura-45);p.turboBloqueado=Math.max(0,p.turboBloqueado-2000);break;
  case 'aurora':if(p.vida>=p.vidaMax)return false;p.vida=Math.min(p.vidaMax,p.vida+60);break;
  case 'vortex':{const gold=estado.ouros.filter(o=>dist(o,p)<=200).slice(0,8);if(!gold.length)return false;for(const o of gold){o.x=p.x;o.y=p.y;}break;}
  case 'titan':if(p.invulneravel>=1500)return false;p.invulneravel=1500;break;
  case 'helix':if(!p.flashRestante)return false;p.flashRestante=Math.max(0,p.flashRestante-2000);break;
  case 'quasar':p.specialTime=5000;p.specialModel=model;break;
  case 'eclipse':{const d=inputDirection(p),x=p.x,y=p.y;p.x-=d.y*70;p.y+=d.x*70;p.flashSerial=(p.flashSerial||0)+1;streak(x,y,p.x,p.y,p.cor);break;}
  case 'seraph':p.specialTime=4000;p.specialModel=model;break;
  default:return false;
 }
 p.specialCd=s.cd;return true;
}
function action(p,a,targetId,model,data={}){
  if(a==='modules'){if(!p.bot)setModuleLoadouts(p,data.loadouts);return;}
  if(a==='recoverShip'){rebuildPilot(p,model,data.wallet,data.owned,data.seq);return;}
  if(a==='species'){if(PILOT_SPECIES.includes(model))p.pilotSpecies=model;return;}
  if(a==='equip'){if(!p.pilot&&Object.prototype.hasOwnProperty.call(SHIPS,model)){if(p.modelo!==model)clearSpecial(p);p.modelo=model;}return;}
  if(a==='respawn'){if(p.morto&&simTime>=p.respawnAt)spawn(p);return;}
  if(p.morto||p.capturedBy)return;
  if(a==='eject'){voluntaryEject(p);return;}
  if(a==='returnShip'){returnShip(p);return;}
  if(a==='heal'){healPlayer(p);return;}
  if(a==='bomb'){throwBomb(p,data.dir);return;}
  if(a==='flash'){performFlash(p,data.dir);return;}
  if(a==='warp'){warpPlayer(p);return;}
  if(a==='fireFarm'){shoot(p,'farm');return;}if(a==='fireEnemy'){shoot(p,'inimigo',targetId);return;}if(a==='fire'){shoot(p,'farm');return;}
  if(p.pilot)return;
  if(a==='special'){activateShipSpecial(p);return;}
  if(a==='polarity'){if(isSonic(p)&&!inHostileHole(p))p.sonicPolarity=p.sonicPolarity===1?-1:1;return;}
  if(a==='sun'){makeSun(p);return;}if(a==='removeSun'){const s=sunNear(p);if(s)removeSun(s,true);return;}if(a==='planet'){makePlanet(p);return;}
  if(a==='magnet'){p.magnetismoSol=!p.magnetismoSol;return;}
  if(a==='blackhole'){startHole(p);return;}
  if(a==='gravity'&&p.gravityUnlocked){const sol=encontrarSolMaisProximo(p.x,p.y);if(sol)estado.gravidadeAumentada={solId:sol.id,tempo:CONFIG.duracaoGravidadeAumentada};return;}
  if(a==='pulse'){pulse(p);return;}
}
function sync(body={}){
  const p=findToken(body.token);if(!p)return {error:'Sessão encerrada. Entre novamente na sala.'};
  applyInput(p,body);
  return {snapshot:body.compact===1?(body.delta===1?wireSnapshot(p,body.base):compactSnapshot(p)):snapshot(p),ack:p.lastSeq};
}
function applyInput(p,body){
  p.atlasSun=Number.isSafeInteger(body.atlasSun)?body.atlasSun:null;p.lastSeen=now();let x=Number(body.input?.x)||0,y=Number(body.input?.y)||0;if(!Number.isFinite(x))x=0;if(!Number.isFinite(y))y=0;
  const d=Math.max(1,Math.hypot(x,y));p.input={x:x/d,y:y/d,turbo:body.input?.turbo===true};
  for(const a of (Array.isArray(body.actions)?body.actions:[]).slice(0,24)){
    if(!Number.isSafeInteger(a?.seq)||a.seq<=p.lastSeq||a.seq>p.lastSeq+120)continue;
    p.lastSeq=a.seq;action(p,a.type,typeof a.targetId==='string'?a.targetId:null,a.model,a);
  }
}
function stepHoles(dt){
  for(const h of [...estado.holes]){
    h.tempo-=dt;if(h.fase==='crescendo')h.raio=Math.min(108,h.raio+8.5*dt/1000);
    else h.colapso-=dt;
    const range=350+h.raio*1.5,core=Math.max(18,h.raio*.78)+8,final=h.fase==='singularidade'&&h.colapso<=0;
    function pull(o){const dx=h.x-o.x,dy=h.y-o.y,d=Math.hypot(dx,dy);if(d>range)return false;if(final)return true;const k=Math.min(d,Math.max(4.8,10.5*(1-d/range)+2.5));if(d){o.x+=dx/d*k;o.y+=dy/d*k;}o.vx*=.35;o.vy*=.35;return dist(o,h)<=core;}
    for(const p of alive()){if(p.id===h.ownerId||p.capturedBy)continue;if(pull(p)){p.capturedBy=h.id;p.x=h.x;p.y=h.y;h.captured.push(p.id);h.raio=Math.min(108,h.raio+12);}}
    estado.planetas=estado.planetas.filter(q=>{if(q.ownerId===h.ownerId||!pull(q))return true;h.planets.push(q);h.raio=Math.min(108,h.raio+16);return false;});
    estado.asteroides=estado.asteroides.filter(a=>{if(dist(a,h)>h.raio)return true;lootAt(a,h.ownerId);h.raio=Math.min(108,h.raio+10);return false;});
    if(final)releaseHole(h,true);else if(h.fase==='crescendo'&&h.raio>=108){h.fase='singularidade';h.colapso=850;}else if(h.fase==='crescendo'&&h.tempo<=0)releaseHole(h,false);
  }
}
function movePlayer(p,dt){
  advanceSpecial(p,dt);
  p.invulneravel=Math.max(0,p.invulneravel-dt);p.flashRestante=Math.max(0,(p.flashRestante||0)-dt);p.warpRestante=Math.max(0,(p.warpRestante||0)-dt);p.pulseRestante=Math.max(0,p.pulseRestante-dt);p.shotCd=p.pilot||p.bot?Math.max(0,(p.shotCd||0)-dt):p.shotCd>0?p.shotCd-dt:0;p.turboBloqueado=Math.max(0,p.turboBloqueado-dt);p.lentidao=Math.max(0,p.lentidao-dt);
  if(p.pilot){p.oxygen=Math.max(0,(p.oxygen||0)-dt);p.pilotFire=Math.max(0,(p.pilotFire||0)-dt);p.pilotDash=Math.max(0,(p.pilotDash||0)-dt);if(p.oxygen<=0){endPilot(p,'oxigenio');return;}}
  if(p.morto||p.capturedBy||inHostileHole(p)){p.turboLigado=false;return;}
  const input=now()-p.lastSeen<700?p.input:{x:0,y:0,turbo:false};
  if(p.pilot){
    p.turboLigado=false;p.magnetismoSol=false;p.vx=p.vx*SURV.drag+input.x*SURV.accel*.15;p.vy=p.vy*SURV.drag+input.y*SURV.accel*.15;
    const sp=Math.hypot(p.vx,p.vy);if(sp>SURV.maxSpeed){p.vx*=SURV.maxSpeed/sp;p.vy*=SURV.maxSpeed/sp;}
    if(!p.pilotFire&&!p.pilotDash&&Math.hypot(input.x,input.y)>.08){p.pilotFacing=input.x<-.05?-1:input.x>.05?1:p.pilotFacing;p.pilotAngle=Math.atan2(input.y,input.x);}
    if(p.pilotDashMove>0){const advance=Math.min(dt,p.pilotDashMove);p.pilotDashMove-=advance;p.x+=(p.pilotDashX||0)*(SURV.dash-SURV.dashStart)*advance/SURV.dashTime;p.y+=(p.pilotDashY||0)*(SURV.dash-SURV.dashStart)*advance/SURV.dashTime;}
    p.x+=p.vx;p.y+=p.vy;p.flashDir=inputDirection(p);return;
  }
  p.turboLigado=input.turbo&&p.turboBloqueado<=0;
  const upgrades=activeModules(p);let vel=((p.turboLigado?CONFIG.naveVelocidadeTurbo:CONFIG.naveVelocidade)+p.velocidadeBonus)*moduleMultiplier(upgrades.speed)*specialSpeed(p,p.modelo);if(p.lentidao>0)vel*=.9;
  p.vx=p.vx*.995+input.x*vel*.15;p.vy=p.vy*.995+input.y*vel*.15;
  if(p.magnetismoSol){const sol=encontrarSolMaisProximo(p.x,p.y);if(sol){const dx=sol.x-p.x,dy=sol.y-p.y,d=Math.hypot(dx,dy)||1;if(d>60){const f=.85/Math.max(1,d/150);p.vx+=dx/d*f;p.vy+=dy/d*f;}}}
  p.x+=p.vx;p.y+=p.vy;
  const f=inputDirection(p);p.flashDir=f;
  if(p.turboLigado){p.temperatura+=CONFIG.taxaAquecimento;if(p.temperatura>=100){p.temperatura=0;p.turboLigado=false;p.turboBloqueado=10000;p.lentidao=3000;}}
  else p.temperatura=Math.max(0,p.temperatura-CONFIG.taxaResfriamento*moduleMultiplier(upgrades.cooling));
  p.poder=Math.min(100,p.poder+.04);
}
function segmentDistance(x,y,nx,ny,a){const dx=nx-x,dy=ny-y,t=clamp(((a.x-x)*dx+(a.y-y)*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x+t*dx-a.x,y+t*dy-a.y);}
function stepShots(){
  if(!estado.tiros.length)return;const pilots=alive();
  estado.tiros=estado.tiros.filter(t=>{
    const p=jugadores.get(t.ownerId);if(!p||p.morto)return false;
    if(t.targetId){const q=jugadores.get(t.targetId);if(!q||q.morto||q.capturedBy){if(!t.wave)return false;t.targetId=null;}else{const desired=Math.atan2(q.y-t.y,q.x-t.x),cur=Math.atan2(t.vy,t.vx),delta=Math.atan2(Math.sin(desired-cur),Math.cos(desired-cur)),angle=cur+clamp(delta,-.19,.19);t.vx=Math.cos(angle)*CONFIG.velocidadeTiro;t.vy=Math.sin(angle)*CONFIG.velocidadeTiro;}}
    const x=t.x,y=t.y,advance=t.wave?Math.min(1,Math.max(0,t.vida)):1,extra=t.wave?SONIC.width:0;t.x+=t.vx*advance;t.y+=t.vy*advance;t.vida-=advance;
    const hit=o=>!t.wave||sonicFirstHit(t,o);
    if(t.tipoAlvo!=='inimigo')for(let i=estado.asteroides.length-1;i>=0;i--){const a=estado.asteroides[i];if(segmentDistance(x,y,t.x,t.y,a)<a.raio+5+extra&&hit(a)){a.vida-=t.damage;if(a.vida<=0){estado.asteroides.splice(i,1);lootAt(a,p.id);}else if(t.wave)applySonicShift(a,t,p,simTime);if(!t.wave)return false;t.targetId=null;}}
    if(t.tipoAlvo!=='farm'){
      for(const q of pilots){if(q.id===p.id||q.morto||q.capturedBy||(!t.wave&&t.targetId&&q.id!==t.targetId))continue;if(segmentDistance(x,y,t.x,t.y,q)<(q.pilot?13:19)+extra&&hit(q)){const shift=t.wave&&q.invulneravel<=0&&!inHostileHole(q),wasPilot=q.pilot;hurt(q,t.damage,p.id);if(shift&&!q.morto&&q.pilot===wasPilot)applySonicShift(q,t,p,simTime);if(!t.wave)return false;t.targetId=null;}}
      for(let i=estado.planetas.length-1;i>=0;i--){const q=estado.planetas[i];if(q.ownerId===p.id)continue;if(segmentDistance(x,y,t.x,t.y,q)<q.raio+5+extra&&hit(q)){q.hp-=t.damage;if(q.hp<=0){estado.planetas.splice(i,1);planetDestroyed(q,p.id);xp(p,35);explosion(q.x,q.y);}if(!t.wave)return false;t.targetId=null;}}
      // Conventional projectiles can damage hostile stars during raids; friendly systems remain immune.
      for(const q of estado.sois){if(q.ownerId===p.id||t.targetId)continue;if(segmentDistance(x,y,t.x,t.y,q)<q.raio+5+extra&&hit(q)){q.hp-=t.damage;if(q.hp<=0){removeSun(q);xp(p,70);}if(!t.wave)return false;}}
    }
    return t.vida>1e-7;
  });
}
function stepBodies(dt){
  for(const a of estado.asteroides){a.x+=a.vx;a.y+=a.vy;}
  for(const p of alive()){
    if(p.capturedBy)continue;
    for(const a of estado.asteroides){if(p.invulneravel<=0&&closeEnough(a,p,a.raio+(p.pilot?10:15))){hurt(p,(a.tipo==='cometa'||a.tipo==='satelite')?16:10);p.invulneravel=750;}}
    for(const q of estado.planetas)if(q.ownerId!==p.id&&closeEnough(q,p,q.raio+(p.pilot?10:18))){hurt(p,(q.danoColisao||10)*.05,q.ownerId);}
    for(const key of ['artefatoSol','artefatoBuracoNegro','fragmentoLaranja']){const a=estado[key];if(a&&closeEnough(p,a,30)){if(key==='artefatoSol')p.temArtefatoSol=true;else if(key==='artefatoBuracoNegro')p.temArtefatoBuracoNegro=true;else p.gravityUnlocked=true;estado[key]=null;}}
    if(p.morto)continue;
    for(let i=estado.heals.length-1;i>=0&&!(p.bot&&p.pilot)&&p.medkits.length<TACTICAL.stockMax;i--){const h=estado.heals[i];if(closeEnough(p,h,30)){p.medkits=[...p.medkits,h.valor];estado.heals.splice(i,1);}}
    for(let i=estado.bombPickups.length-1;i>=0&&p.bombStock<BOMB.stock;i--){if(closeEnough(p,estado.bombPickups[i],30)){p.bombStock++;estado.bombPickups.splice(i,1);}}
    collectGold(p,p,30);
  }
  // Friendly planets mine gold and asteroids. Only same-owner planets fuse.
  for(const p of estado.planetas){
    const owner=jugadores.get(p.ownerId);
    if(!owner)continue;
    collectGold(p,owner,p.raio+25);
    for(let i=estado.asteroides.length-1;i>=0;i--){const a=estado.asteroides[i];if(closeEnough(a,p,a.raio+p.raio)){a.vida-=(p.danoColisao||10)*.15;if(a.vida<=0){estado.asteroides.splice(i,1);lootAt(a,p.ownerId);}}}
  }
  const removed=new Set(),destroyedSuns=new Set();
  const planets=estado.planetas;
  function touching(a,b){const dx=a.x-b.x,dy=a.y-b.y,r=a.raio+b.raio;return dx*dx+dy*dy<r*r;}
  function canHit(key){
    if((contactCooldown.get(key)||0)>simTime)return false;
    contactCooldown.set(key,simTime+CONTACT_MS);return true;
  }
  function destroyPlanet(p,attacker){
    if(removed.has(p)||p.hp>0)return;
    removed.add(p);planetDestroyed(p,attacker);xp(jugadores.get(attacker),35);explosion(p.x,p.y);
  }
  const cells=new Map(),cellSize=96,useGrid=planets.length>=24;
  const key=(x,y)=>x+','+y;
  const cellOf=p=>key(Math.floor(p.x/cellSize),Math.floor(p.y/cellSize));
  if(useGrid)for(let i=0;i<planets.length;i++){const k=cellOf(planets[i]);let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(i);}
  function candidates(a,after){if(!useGrid){const out=[];for(let j=after+1;j<planets.length;j++)out.push(j);return out;}const x=Math.floor(a.x/cellSize),y=Math.floor(a.y/cellSize),out=[];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const list=cells.get(key(x+dx,y+dy));if(list)for(const j of list)if(j>after&&!removed.has(planets[j]))out.push(j);}return out.sort((a,b)=>a-b);}
  for(let i=0;i<planets.length;i++){
    const a=planets[i];if(removed.has(a))continue;let js=candidates(a,i);
    for(let ci=0;ci<js.length;ci++){
    const j=js[ci],b=planets[j];if(removed.has(a))break;if(removed.has(b)||!touching(a,b))continue;
    if(a.ownerId!==b.ownerId){
      const key='p:'+Math.min(a.id,b.id)+':'+Math.max(a.id,b.id);
      if(canHit(key)){
        const da=Math.max(1,a.danoColisao||10),db=Math.max(1,b.danoColisao||10);
        a.hp-=db;b.hp-=da;
        // Ambos aplicam o impacto, mesmo quando são destruídos simultaneamente.
        destroyPlanet(a,b.ownerId);destroyPlanet(b,a.ownerId);
      }
      continue;
    }
    const m=a.massa+b.massa;a.vx=(a.vx*a.massa+b.vx*b.massa)/m;a.vy=(a.vy*a.massa+b.vy*b.massa)/m;a.massa=m;
    a.hpMax=Math.max(a.hpMax,b.hpMax)*1.5;a.hp=Math.min(a.hpMax,a.hp+b.hp*.5);a.danoColisao+=b.danoColisao;
    a.raio=Math.min(32,Math.hypot(a.raio,b.raio)*1.12);a.x=(a.x+b.x)/2;a.y=(a.y+b.y)/2;removed.add(b);
    js=candidates(a,j);ci=-1;
    }
  }
  for(const p of planets){
    if(removed.has(p))continue;
    for(const sun of estado.sois){
      if(sun.ownerId===p.ownerId||destroyedSuns.has(sun)||!touching(p,sun))continue;
      if(!canHit('s:'+p.id+':'+sun.id))continue;
      sun.hp=Math.max(0,sun.hp-Math.max(1,p.danoColisao||10));
      if(sun.hp<=0){destroyedSuns.add(sun);xp(jugadores.get(p.ownerId),70);}
    }
  }
  if(removed.size)estado.planetas=planets.filter(p=>!removed.has(p));
  if(destroyedSuns.size)for(const sun of destroyedSuns)removeSun(sun);
  for(const [key,until] of contactCooldown)if(until<=simTime)contactCooldown.delete(key);
  estado.ouros=estado.ouros.filter(o=>(o.tempo-=dt)>0);
  estado.heals=estado.heals.filter(o=>(o.tempo-=dt)>0);
  estado.bombPickups=estado.bombPickups.filter(o=>(o.tempo-=dt)>0);
  for(const key of ['artefatoSol','artefatoBuracoNegro','fragmentoLaranja'])if(estado[key]&&(estado[key].tempo-=dt)<=0)estado[key]=null;
}
function farm(){
  if(simTime<nextFarm&&simTime<nextComet&&simTime<nextSatellite&&simTime<nextLoot)return;
  const ready=alive().filter(p=>!p.capturedBy);
  if(!ready.length)return;
  if(simTime>=nextFarm){
    nextFarm=simTime+2600;estado.asteroides=estado.asteroides.filter(a=>ready.some(p=>dist(a,p)<2100));
    for(const p of ready){setNave(p);let n=estado.asteroides.filter(a=>a.tipo!=='cometa'&&a.tipo!=='satelite'&&dist(a,p)<900).length;while(n<ARENA_LIMITS.nearAsteroids&&estado.asteroides.filter(a=>a.tipo!=='cometa').length<ARENA_LIMITS.asteroids){gerarAsteroide();estado.asteroides.at(-1).id=nextItem++;n++;}}
  }
  if(simTime>=nextComet){nextComet=simTime+CONFIG.intervaloCometa;setNave(ready[Math.floor(Math.random()*ready.length)]);const before=estado.asteroides.length;gerarCometaInteligente();if(estado.asteroides.length>before)estado.asteroides.at(-1).id=nextItem++;}
  if(simTime>=nextSatellite){
    nextSatellite=simTime+(opts.local?12000:20000);
    const candidates=ready.filter(p=>!estado.asteroides.some(a=>a.tipo==='satelite'&&dist(a,p)<850));
    if(candidates.length){setNave(candidates[Math.floor(Math.random()*candidates.length)]);const before=estado.asteroides.length;gerarCometaInteligente('satelite');if(estado.asteroides.length>before)estado.asteroides.at(-1).id=nextItem++;}
  }
  if(simTime>=nextLoot){nextLoot=simTime+7600;const p=ready[Math.floor(Math.random()*ready.length)],a=Math.random()*Math.PI*2,d=350+Math.random()*350,pt={x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d,tempo:60000};if(!estado.artefatoBuracoNegro)estado.artefatoBuracoNegro=pt;else if(!estado.artefatoSol)estado.artefatoSol=pt;else if(!estado.fragmentoLaranja)estado.fragmentoLaranja=pt;}
}
/* Local Arcade: bounded AI, one shared simulation, no network or duplicated physics. */
const BOT_NAMES=['Íon','Vórtice','Nebula'];
function addBots(){
  if(!opts.local)return;
  const count=[...jugadores.values()].filter(p=>p.bot).length;
  for(let i=count;i<3;i++){
    const r=join({gameplayVersion:30,nome:'BOT · '+BOT_NAMES[i],pilotSpecies:PILOT_SPECIES[i+1],modelo:'hd',escala:115});
    if(r.error)break;const p=jugadores.get(r.id);p.bot=true;p.botIndex=i;p.thinkAt=0;p.botGoal=null;p.flashRestante=1500+i*1000;
  }
}
function botFire(p,target,farm){
  if(isSonic(p)){shoot(p,farm?'farm':'inimigo',farm?null:target.id);return;}
  if(p.shotCd>0||estado.tiros.length>ARENA_LIMITS.shots-3||dist(p,target)>560)return;
  const dx=target.x+(target.vx||0)*Math.min(25,dist(p,target)/CONFIG.velocidadeTiro*.5)-p.x,dy=target.y+(target.vy||0)*Math.min(25,dist(p,target)/CONFIG.velocidadeTiro*.5)-p.y;
  const a=Math.atan2(dy,dx);
  for(const off of [-.22,0,.22])estado.tiros.push({id:nextItem++,ownerId:p.id,tipoAlvo:farm?'farm':'inimigo',targetId:null,x:p.x,y:p.y,vx:Math.cos(a+off)*CONFIG.velocidadeTiro,vy:Math.sin(a+off)*CONFIG.velocidadeTiro,vida:CONFIG.vidaTiro,cor:p.cor,count:1,damage:shipSpec(p).damage+p.danoBonus});
  p.shotCd=480+p.botIndex*55+Math.random()*110;
}
function nearest(list,p,max=Infinity){let result=null,range=max;for(const q of list){const d=dist(p,q);if(d<range){range=d;result=q;}}return result;}
function updateBot(p,dt){
  p.lastSeen=now();
  if(p.morto){if(simTime>=p.respawnAt){spawn(p);p.botGoal=null;p.thinkAt=0;}return;}
  if(p.capturedBy||inHostileHole(p)){p.input={x:0,y:0,turbo:false};return;}
  if(p.medkits?.length&&p.vida<=p.vidaMax*.75)healPlayer(p);
  if(p.pilot){
    // Ejected rival is a vulnerable escape pilot, not a ship reconstruction transaction.
    const enemy=nearest(alive().filter(q=>q!==p&&!q.capturedBy),p,1000);
    const dx=enemy?p.x-enemy.x:Math.cos(p.pilotAngle||0),dy=enemy?p.y-enemy.y:Math.sin(p.pilotAngle||0),d=Math.hypot(dx,dy)||1;
    p.input={x:dx/d,y:dy/d,turbo:false};
    if(enemy&&d<SURV.shotRange)shoot(p,'inimigo',enemy.id);
    // Oxygen is finite; no healing, buying or premature respawn.
    return;
  }
  if(simTime>=p.thinkAt||!p.botGoal){
    p.thinkAt=simTime+240+p.botIndex*29;
    const suns=ownSuns(p),mine=estado.planetas.filter(q=>q.ownerId===p.id),rivals=alive().filter(q=>q!==p&&!q.capturedBy);
    const enemy=nearest(rivals,p),ed=enemy?dist(p,enemy):Infinity,limit=sunLimit(p);
    const hostileSuns=estado.sois.filter(q=>q.ownerId!==p.id),hostilePlanets=estado.planetas.filter(q=>q.ownerId!==p.id);
    const hostile=nearest(hostilePlanets,p,530)||nearest(hostileSuns,p,530);
    const rock=nearest(estado.asteroides,p,1400),heal=p.medkits.length<TACTICAL.stockMax&&p.vida<900?nearest(estado.heals,p,750):null;
    const artifact=!p.temArtefatoSol&&suns.length<limit&&estado.artefatoSol&&dist(p,estado.artefatoSol)<2000?estado.artefatoSol:null;
    // Separate strategic goals from movement. Every bot has a staggered raid cycle.
    const cycle=(simTime+p.botIndex*6800)%44000,raid=cycle>=17000;
    const phase=Math.floor((simTime+p.botIndex*6800)/44000);
    let locked=rivals.find(q=>q.id===p.botThreatId);
    if(!locked||simTime>=p.botPursueUntil){p.botThreatId=null;locked=null;}
    if(enemy&&ed<520&&(!locked||(ed<260&&dist(p,locked)>900))){
      p.botThreatId=enemy.id;p.botPursueUntil=simTime+15000;locked=enemy;
    }
    let attack=null,attackSun=null; p.botIntent='economia';
    if(!suns.length)makeSun(p);
    if(heal&&p.vida<500&&ed>350){p.botGoal={x:heal.x,y:heal.y};p.botIntent='cura';}
    else if(locked){attack=locked;p.botIntent='perseguicao';}
    else if(raid&&rivals.length){
      // Choose one ship or an enemy system for the raid, even when thousands of units away.
      let order=p.botOrder;
      if(!order||order.phase!==phase||order.until<=simTime){
        let star=(phase+p.botIndex)%2===0?nearest(hostileSuns,p):null;
        if(star)order={phase,kind:'sun',id:star.id,until:simTime+22000};
        else {const ranked=rivals.slice().sort((a,b)=>dist(p,a)-dist(p,b));const rival=ranked[(phase+p.botIndex)%ranked.length];order={phase,kind:'ship',id:rival.id,until:simTime+22000};}
        p.botOrder=order;
      }
      if(order.kind==='sun')attackSun=hostileSuns.find(q=>q.id===order.id);
      else attack=rivals.find(q=>q.id===order.id);
      if(!attack&&!attackSun){p.botOrder=null;attack=enemy;}
      p.botIntent=attackSun?'invasao':'caca';
    }else if(hostileSuns.length&&raid){attackSun=nearest(hostileSuns,p);p.botIntent='invasao';}
    else{
      const current=ownSuns(p);
      const sun=current.find(s=>mine.filter(q=>q.solOrbitaId===s.id).length<2);
      if(artifact&&dist(p,artifact)<850){p.botGoal={x:artifact.x,y:artifact.y};}
      else if(sun&&mine.length<Math.min(16,limit*3)&&(!p.temArtefatoSol||mine.length<current.length)){
        const k=mine.filter(q=>q.solOrbitaId===sun.id).length,a=p.botIndex*2.1+k*2.1,r=120+k*65;
        const goal={x:sun.x+Math.cos(a)*r,y:sun.y+Math.sin(a)*r};
        p.botGoal=goal;if(dist(p,goal)<55&&encontrarSolMaisProximo(p.x,p.y,p.id)?.id===sun.id)makePlanet(p);
      }else if(current.length<limit&&(p.temArtefatoSol||p.solRefunds)){
        if(!p.expandGoal||estado.sois.some(s=>dist(s,p.expandGoal)<530)){
          let best=null,bestScore=-Infinity;
          for(let i=0;i<8;i++){const a=i*Math.PI/4+p.botIndex*.4,g={x:p.x+Math.cos(a)*850,y:p.y+Math.sin(a)*850},d=Math.min(...estado.sois.map(s=>dist(s,g)));if(d>bestScore){best=g;bestScore=d;}}
          p.expandGoal=best;
        }
        p.botGoal=p.expandGoal;
        if(dist(p,p.expandGoal)<80&&estado.sois.every(s=>dist(s,p)>530)){makeSun(p);p.expandGoal=null;}
      }else if(artifact){p.botGoal={x:artifact.x,y:artifact.y};}
      else if(rock){const a=Math.atan2(p.y-rock.y,p.x-rock.x);p.botGoal={x:rock.x+Math.cos(a)*185,y:rock.y+Math.sin(a)*185};}
      else if(enemy){attack=enemy;p.botIntent='caca';}
      else p.botGoal={x:p.x+Math.cos(simTime/8000+p.botIndex)*700,y:p.y+Math.sin(simTime/8000+p.botIndex)*700};
    }
    if(attack){
      const d=dist(p,attack),a=Math.atan2(p.y-attack.y,p.x-attack.x)+(d<430?(p.botIndex%2?.64:-.64):0);
      const lead=Math.min(14,d/55);
      p.botGoal={x:attack.x+Math.cos(a)*235+(attack.vx||0)*lead,y:attack.y+Math.sin(a)*235+(attack.vy||0)*lead};
      if(d<=550){botFire(p,attack,false);if(!p.botThreatId){p.botThreatId=attack.id;p.botPursueUntil=simTime+15000;}}
      if(p.flashRestante<=0&&d<350){
        const dir=p.botIndex%2?1:-1,dx=attack.x-p.x,dy=attack.y-p.y,len=Math.max(1,d),x=p.x,y=p.y;
        p.x-=dy/len*dir*115;p.y+=dx/len*dir*115;p.flashRestante=CONFIG.flashRecarga;streak(x,y,p.x,p.y,p.cor);
      }
    }else if(attackSun){
      const a=Math.atan2(p.y-attackSun.y,p.x-attackSun.x);
      p.botGoal={x:attackSun.x+Math.cos(a)*310,y:attackSun.y+Math.sin(a)*310};
      const guards=hostilePlanets.filter(q=>q.solOrbitaId===attackSun.id);
      const target=nearest(guards,p,550)||attackSun;
      botFire(p,target,false);
    }else if(hostile){botFire(p,hostile,false);}
    else if(rock&&dist(p,rock)<520){botFire(p,rock,true);}
  }
  const g=p.botGoal||p,dx=g.x-p.x,dy=g.y-p.y,d=Math.hypot(dx,dy)||1;
  const traveling=p.botIntent==='perseguicao'||p.botIntent==='caca'||p.botIntent==='invasao';
  // Use the ordinary turbo only on a long approach, respecting its heat and cooldown.
  if(!traveling||d<450||p.temperatura>=75||p.turboBloqueado>0)p.botRush=false;
  else if(d>900&&p.temperatura<25)p.botRush=true;
  const speed=Math.min(p.botRush?22:traveling?11:6,d/25),tx=dx/d*speed,ty=dy/d*speed,ax=(tx-p.vx)*.55,ay=(ty-p.vy)*.55,m=Math.max(1,Math.hypot(ax,ay));
  p.input={x:ax/m,y:ay/m,turbo:!!p.botRush};
}
function localFrame(body,steps){
  if(!opts.local)return {error:'Motor local indisponível'};
  const p=findToken(body.token);if(!p)return {error:'Sessão local encerrada'};
  if(timed&&simTime>=MATCH_DURATION)return {snapshot:compactSnapshot(p),ack:p.lastSeq};
  applyInput(p,body);
  for(let i=0;i<clamp(Math.floor(steps)||0,0,3);i++)tick(1000/60);
  return {snapshot:compactSnapshot(p),ack:p.lastSeq};
}
function exportLocal(t){
  if(timed||!opts.local||!findToken(t))return null;
  // Manual save keeps the world, not transient projectiles, pulses and contact timers.
  const world={};for(const k of ['sois','planetas','asteroides','ouros','heals','bombPickups','holes','portals','artefatoSol','artefatoBuracoNegro','fragmentoLaranja','gravidadeAumentada'])world[k]=estado[k];
  return JSON.parse(JSON.stringify({version:32,token:t,simTime,nextSun,nextItem,nextFarm,nextComet,nextSatellite,nextLoot,atlasOrigin,atlasNext,players:[...jugadores.values()].map(({wire,botGoal,botEnemy,expandGoal,botOrder,atlasSun,...p})=>p),tokens:[...tokens],world}));
}
function restoreLocal(data){
  if(timed||!opts.local||![13,14,15,16,17,19,20,21,24,25,26,29,30,32].includes(data?.version)||!Array.isArray(data.players)||data.players.length<1||data.players.length>4||!Array.isArray(data.tokens)||!data.world)return null;
  if(!data.players.every(p=>typeof p.id==='string'&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.vida))||!data.tokens.some(([t,id])=>t===data.token&&data.players.some(p=>p.id===id&&!p.bot)))return null;
  jugadores.clear();tokens.clear();simTime=Math.max(0,Number(data.simTime)||0);nextSun=Math.max(1,Number(data.nextSun)||1);nextItem=Math.max(1,Number(data.nextItem)||1);nextFarm=Number(data.nextFarm)||simTime;nextComet=Number(data.nextComet)||simTime;nextSatellite=Number(data.nextSatellite)||simTime;nextLoot=Number(data.nextLoot)||simTime;
  for(const p of data.players){p.lastSeen=now();p.lastSeq=0;p.thinkAt=0;p.botGoal=null;p.botOrder=null;p.botRush=false;p.atlasSun=null;p.input={x:0,y:0,turbo:false};p.solRefunds=p.solRefunds||0;p.warpRestante=clamp(Number(p.warpRestante)||0,0,MOBILITY.warpCooldown);p.flashRestante=clamp(Number(p.flashRestante)||0,0,CONFIG.flashRecarga);p.flashDir=unitDirection(p.flashDir)||{x:1,y:0};p.modelo=shipModel(p.modelo);p.pilotSpecies=pilotSpecies(p.pilotSpecies||(p.bot?PILOT_SPECIES[(p.botIndex||0)+1]:null));p.pilot=!!p.pilot&&!p.morto;p.oxygen=p.pilot?clamp(Number(p.oxygen)||0,0,SURV.oxygen):0;p.pilotFire=0;p.pilotDash=0;p.pilotDashMove=0;p.recoverySeq=0;p.recoveryCost=0;if(p.pilot){p.vidaMax=p.bot?BOT_EJECTION_HP:SURV.hp;p.vida=clamp(p.vida,1,p.vidaMax);if(p.bot){p.botEscape=true;p.oxygen=Math.min(p.oxygen,BOT_EJECTION_OXYGEN);p.medkits=[];}}if(p.bot&&p.morto){p.respawnAt=Math.max(simTime,Number(p.respawnAt)||simTime)+(data.version<25?BOT_RESPAWN_DELAY:0);}normalizeTactical(p);normalizeSpecial(p);p.masteryEarned=Object.fromEntries(Object.keys(SHIPS).map(k=>[k,clamp(Math.floor(Number(p.masteryEarned?.[k])||0),0,1e9)]).filter(([,v])=>v>0));setModuleLoadouts(p,p.bot?null:p.moduleLoadouts);jugadores.set(p.id,p);}
  for(const [t,id] of data.tokens)if(jugadores.has(id))tokens.set(t,id);
  for(const k of ['sois','planetas','asteroides','ouros','heals','bombPickups','holes','portals'])estado[k]=Array.isArray(data.world[k])?data.world[k]:[];
  nextSun=Math.max(nextSun,1,...estado.sois.map(s=>s.id+1));restoreAtlas(data);
  estado.portals=estado.portals.filter(w=>w&&[w.entrada?.x,w.entrada?.y,w.saida?.x,w.saida?.y,w.angulo].every(Number.isFinite)).map(w=>({...w,usado:false}));
  for(const k of ['artefatoSol','artefatoBuracoNegro','fragmentoLaranja','gravidadeAumentada'])estado[k]=data.world[k]||null;
  estado.tiros=[];estado.pulses=[];estado.bombs=[];estado.flashes=[];estado.explosoes=[];contactCooldown.clear();collapseCandidates.clear();
  const p=findToken(data.token);return p?{id:p.id,token:data.token,snapshot:compactSnapshot(p)}:null;
}
function tick(dt=1000/60){
  if(timed&&simTime>=MATCH_DURATION)return;
  dt=clamp(dt,1,50);
  if(timed)dt=Math.min(dt,MATCH_DURATION-simTime);
  simTime+=dt;if(timed&&MATCH_DURATION-simTime<1e-5)simTime=MATCH_DURATION;
  for(const p of [...jugadores.values()])if(now()-p.lastSeen>30000)removePlayer(p);
  if(!jugadores.size)return;
  if(opts.local)for(const p of jugadores.values())if(p.bot)updateBot(p,dt);
  for(const p of jugadores.values())movePlayer(p,dt);
  if(estado.gravidadeAumentada&&(estado.gravidadeAumentada.tempo-=dt)<=0)estado.gravidadeAumentada=null;
  atualizarPlanetas(dt);stepHoles(dt);stepShots();stepPulses(dt);stepBombs(dt);stepBodies(dt);collapseEmptySystems();farm();
  if(simTime>=nextConstellations){nextConstellations=simTime+500;verificarConstelacoes();}
  estado.explosoes=estado.explosoes.filter(e=>{e.tempo-=dt;e.raio+=(e.raioMax-e.raio)*.16;e.alfa=Math.max(0,e.tempo/420);return e.tempo>0;});
  estado.flashes=estado.flashes.filter(e=>(e.tempo-=dt)>0);
}
const WIRE_FIELDS={"players":["id","nome","cor","corNome","hue","modelo","escala","x","y","vx","vy","vida","morto","captured","score","mortes","turboLigado","magnetismoSol","vidaMax","nivel","invulneravel","pilot","pilotFire","pilotDash","pilotFacing","pilotAngle","pilotSpecies"],"sois":["id","ownerId","nome","x","y","raio","cor","hp","hpMax","massa","brilho","tipo"],"planetas":["id","ownerId","nome","x","y","vx","vy","raio","cor","hp","hpMax","solOrbitaId","signo","elemento","brilho","tipo","aliado"],"asteroides":["id","tipo","x","y","vx","vy","raio","vida","maxVida"],"ouros":["x","y","valor","tempo"],"tiros":["id","ownerId","x","y","vx","vy","vida","targetId","tipoAlvo","count","pilotShot","wave"],"heals":["id","x","y","valor","tempo"],"bombPickups":["id","x","y","tempo"],"bombs":["id","ownerId","x","y","sx","sy","tempo","phase","raio","implosion"],"pulses":["id","ownerId","x","y","raio","tempo","max","range"],"explosoes":["x","y","raio","alfa","tempo"],"flashes":["x","y","nx","ny","cor","tempo","max"],"holes":["id","ownerId","x","y","raio","tempo","fase","colapso"]};
function snapshot(p,compact=false){
  const near=o=>closeEnough(o,p,2600),rawPlanets=estado.planetas.filter(near),ids=new Set(rawPlanets.map(q=>q.solOrbitaId));
  const pack=(o,key)=>{const fields=WIRE_FIELDS[key],row=new Array(fields.length);for(let i=0;i<fields.length;i++){const k=fields[i],v=k==='aliado'?o.ownerId===p.id:o[k];row[i]=typeof v==='number'?(k==='x'||k==='y'?Math.round(v*10)/10:k==='invulneravel'||key==='heals'&&k==='tempo'?Math.ceil(v/250)*250:Math.round(v*100)/100):v===undefined?null:v;}return row;};
  const select=(key,list)=>compact?list.map(o=>pack(o,key)):list;
  const planets=compact?select('planetas',rawPlanets):rawPlanets.map(q=>({id:q.id,ownerId:q.ownerId,tipo:q.tipo,nome:q.nome,signo:q.signo,elemento:q.elemento,solOrbitaId:q.solOrbitaId,x:q.x,y:q.y,vx:q.vx,vy:q.vy,raio:q.raio,cor:q.cor,brilho:q.brilho,hp:q.hp,hpMax:q.hpMax,aliado:q.ownerId===p.id,trilha:[]}));
  const rawSuns=estado.sois.filter(q=>near(q)||ids.has(q.id));
  const rawHoles=estado.holes.filter(h=>h.ownerId===p.id||near(h));
  const holes=compact?select('holes',rawHoles):rawHoles.map(h=>({id:h.id,ownerId:h.ownerId,x:h.x,y:h.y,raio:h.raio,tempo:h.tempo,fase:h.fase,colapso:h.colapso}));
  const portals=estado.portals.filter(w=>w.ownerId===p.id||near(w.entrada)||near(w.saida));
  const upgrades=activeModules(p);const own={...publicPlayer(p),masteryEarned:p.masteryEarned||EMPTY_MASTERY,sonicPolarity:p.sonicPolarity===1?1:-1,specialCd:Math.ceil((p.specialCd||0)/100)*100,specialTime:Math.ceil((p.specialTime||0)/100)*100,specialModel:p.specialModel||"",moduleSpeed:upgrades.speed,moduleDamage:upgrades.damage,moduleRate:upgrades.rate,moduleCooling:upgrades.cooling,parked:p.parked||null,medkits:p.medkits||EMPTY_MEDKITS,bombStock:p.bombStock||0,suitHP:p.suitHP??SURV.hp,oxygen:p.pilot?Math.ceil(p.oxygen/100)*100:0,pilotDeathReason:p.pilotDeathReason||null,recoverySeq:p.recoverySeq||0,recoveryCost:p.recoveryCost||0,temperatura:p.temperatura,poder:p.poder,ouro:p.ouro,xp:p.xp,nivel:p.nivel,proximoSigno:p.proximoSigno,quantidadeSoisCriados:p.quantidadeSoisCriados,temArtefatoSol:p.temArtefatoSol,temArtefatoBuracoNegro:p.temArtefatoBuracoNegro,velocidadeBonus:p.velocidadeBonus,danoBonus:p.danoBonus,defesaBonus:p.defesaBonus,turboBloqueado:p.turboBloqueado,lentidao:p.lentidao,flashRestante:p.flashRestante,flashSerial:p.flashSerial||0,warpRestante:p.warpRestante||0,parkedDestroyed:p.parkedDestroyed||0,pulseRestante:p.pulseRestante,xpNeed:xpNeed(p.nivel),gravityUnlocked:p.gravityUnlocked,respawnIn:p.morto?Math.max(0,p.respawnAt-simTime):0,solRefunds:p.solRefunds||0,removeSunReady:!!sunNear(p),ownSunLimit:sunLimit(p),ownSunCount:estado.sois.filter(s=>s.ownerId===p.id).length,ownPlanetCount:estado.planetas.filter(q=>q.ownerId===p.id).length};
  if(compact)for(const k of ['x','y','vx','vy','vida','temperatura','poder','turboBloqueado','flashRestante','respawnIn'])if(typeof own[k]==='number')own[k]=Math.round(own[k]*100)/100;
  const list=(key)=>select(key,estado[key].filter(near));
  const match=timed?{remaining:Math.max(0,Math.ceil(MATCH_DURATION-simTime)),finished:simTime>=MATCH_DURATION,xp:p.matchXP||0,gold:p.ouro||0,kills:p.score||0,score:(p.matchXP||0)+10*(p.ouro||0)+100*(p.score||0)}:null;
  return {arenaVersion:11,gameplayVersion:30,atlas:atlasSnapshot(),atlasDetail:atlasDetail(p),roomAddresses:roomAddresses(),...(match?{match}:{}),...(compact?{compact:1}:{}),t:compact?Math.round(simTime):simTime,you:own,players:select('players',[...jugadores.values()].map(publicPlayer)),sois:compact?select('sois',rawSuns):rawSuns.map(q=>({...q,aliado:q.ownerId===p.id})),planetas:planets,asteroides:list('asteroides'),ouros:list('ouros'),tiros:list('tiros'),explosoes:list('explosoes'),flashes:list('flashes'),heals:list('heals'),bombPickups:list('bombPickups'),bombs:compact?list('bombs'):estado.bombs.filter(near).map(({damage,...b})=>b),pulses:compact?list('pulses'):estado.pulses.filter(near).map(({hit,damage,...w})=>w),holes,portals,artefatoSol:estado.artefatoSol&&near(estado.artefatoSol)?estado.artefatoSol:null,artefatoBuracoNegro:estado.artefatoBuracoNegro&&near(estado.artefatoBuracoNegro)?estado.artefatoBuracoNegro:null,fragmentoLaranja:estado.fragmentoLaranja&&near(estado.fragmentoLaranja)?estado.fragmentoLaranja:null,gravidadeAumentada:estado.gravidadeAumentada};
}
function compactSnapshot(p){return snapshot(p,true);}
/* Delta across acknowledged snapshots. All positions remain authoritative.
   Numeric bit masks carry only changed fields, never a copy of static metadata. */
const DELTA_ROWS=['players','sois','planetas','asteroides','tiros','holes','heals','bombPickups','bombs','pulses'];
function wireSnapshot(p,base){
  const cur=compactSnapshot(p),prev=p.wire,seq=(prev?.seq||0)+1;
  const topJSON={};for(const [k,v] of Object.entries(cur))if(k!=='you'&&!DELTA_ROWS.includes(k))topJSON[k]=JSON.stringify(v);
  p.wire={seq,snap:cur,topJSON};
  if(!prev||base!==prev.seq||seq%100===0){cur.wireSeq=seq;return cur;}
  const top={},you={},rows={};
  for(const [k,v] of Object.entries(topJSON))if(v!==prev.topJSON[k])top[k]=cur[k];
  for(const [k,v] of Object.entries(cur.you))if(v!==prev.snap.you[k])you[k]=v;
  for(const key of DELTA_ROWS){
    const old=new Map(prev.snap[key].map(row=>[row[0],row])),removed=[],patches=[];
    for(const row of cur[key]){
      const prior=old.get(row[0]);old.delete(row[0]);
      if(!prior){patches.push([row[0],-1,...row.slice(1)]);continue;}
      let mask=0,values=[];
      for(let i=1;i<row.length;i++)if(row[i]!==prior[i]){mask|=1<<i;values.push(row[i]);}
      if(mask)patches.push([row[0],mask,...values]);
    }
    for(const id of old.keys())removed.push(id);
    if(removed.length||patches.length)rows[key]=[removed,patches];
  }
  return {wireDelta:1,wireSeq:seq,base:prev.seq,top,you,rows};
}

return {join,sync,leave,info,tick,...(opts.local?{addBots,localFrame,exportLocal,restoreLocal}:{}),...(opts.test?{debug:{estado,jugadores,action,snapshot}}:{})};
}
if(typeof module!=='undefined')module.exports={createArena};else globalThis.createArena=createArena;
