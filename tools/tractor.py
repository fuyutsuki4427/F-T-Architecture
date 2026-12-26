"""Build the original modular field tractor. Run from the repository in Blender background mode."""
import bpy, bmesh, os
from pathlib import Path
from math import pi, sin, cos
from mathutils import Vector as V, Matrix as M

out = Path(__file__).resolve().parent.parent
(out/'work').mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.fps=30
materials={}
names={
'paint':'0D897B','light':'30BFA4','dark':'164D52','stripe':'D9F460','white':'E9F0F1',
'tyre':'222834','lug':'2B333E','rub':'131F2B','iron':'394955','steel':'728892','silver':'C1CDD3',
'chrome':'E3EFF7','navy':'213746','amber':'FF9529','signal':'E53826','led':'E1FAFF',
'glass':'6192A6','hose':'273342','blue':'258CCA','copper':'C47739','red':'CE4133','gold':'FFBA49'}
for k,h in names.items():
    m=bpy.data.materials.new(k)
    values=[int(h[i:i+2],16)/255 for i in [0,2,4]]
    rgba=[((v+.055)/1.055)**2.4 if v>.04045 else v/12.92 for v in values]+[.43 if k=='glass' else 1]
    m.diffuse_color=rgba
    m.metallic=.7 if k in ('chrome','silver','steel','copper') else .32 if k in ('paint','iron','navy','dark') else .05
    m.roughness=.23 if k in ('glass','paint','chrome','light') else .77 if k in ('tyre','lug','rub','hose') else .4
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    for key,val in [('Base Color',rgba),('Metallic',m.metallic),('Roughness',m.roughness),('Alpha',rgba[3])]:
        bs.inputs[key].default_value=val
    materials[k]=m

# Build batches by functional assembly and finish. Blender Z is vertical, nose toward -X.
pieces={}
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
def mesh(c,k,v,f,b=0,smooth=False):
    key=(str(c),k)
    vs,fs,sm=pieces.setdefault(key,([],[],[]))
    if b:
        bm=bmesh.new()
        vert=[bm.verts.new(p) for p in v]
        for face in f:bm.faces.new([vert[i] for i in face])
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=b,segments=2,affect='EDGES',clamp_overlap=True)
        bm.verts.index_update()
        v=[p.co.copy() for p in bm.verts]
        f=[tuple(p.index for p in face.verts) for face in bm.faces]
        bm.free()
    n=len(vs)
    vs.extend(v)
    fs.extend([tuple(n+i for i in face) for face in f])
    sm.extend([smooth and len(face)==4 for face in f])
def bridge(n,count,closed=False):
    return [(k*n+j,k*n+(j+1)%n,((k+1)%count)*n+(j+1)%n,((k+1)%count)*n+j)
      for k in range(count if closed else count-1) for j in range(n)]
def layers(c,k,rings,b=0):
    n=len(rings[0])
    mesh(c,k,[p for r in rings for p in r],bridge(n,len(rings))+[tuple(reversed(range(n))),tuple(range((len(rings)-1)*n,len(rings)*n))],b)
def box(c,k,pos,size,b=.0,rot=None):
    a,d,h=[v/2 for v in size]
    rot=rot if rot is not None else M.Identity(3)
    layers(c,k,[[V(pos)+rot@V((x,y,z)) for x,y in [(-a,-d),(a,-d),(a,d),(-a,d)]] for z in (-h,h)],b)
def rod(c,k,p,q,r,n=12,r2=None):
    p,q=V(p),V(q)
    u=(q-p).normalized()
    a=u.orthogonal().normalized()
    d=u.cross(a)
    pts=[o+(cos(i*2*pi/n)*a+sin(i*2*pi/n)*d)*s for o,s in [(p,r),(q,r if r2 is None else r2)] for i in range(n)]
    mesh(c,k,pts,bridge(n,2)+[tuple(reversed(range(n))),tuple(range(n,n*2))],smooth=n>8)
def line(c,k,pts,r,n=10):
    for p,q in zip(pts,pts[1:]):
        t=(V(q)-V(p)).normalized()*(r*.28)
        rod(c,k,V(p)-t,V(q)+t,r,n)
def beam(c,k,p,q,w,h=None,b=0):
    a,d=V(p),V(q)
    box(c,k,(a+d)*.5,(w,h or w,(d-a).length),b,(d-a).to_track_quat('Z','Y').to_matrix())
def ring(c,k,center,profile,n=48):
    pts=[V(center)+V((r*cos(i*2*pi/n),y,r*sin(i*2*pi/n))) for y,r in profile for i in range(n)]
    mesh(c,k,pts,bridge(n,len(profile),True),smooth=True)
def arc(c,k,x,y,z,r,t,w,a,d):
    layers(c,k,[[(x+R*cos(angle),y+dy,z+R*sin(angle)) for R,dy in [(r,-w/2),(r+t,-w/2),(r+t,w/2),(r,w/2)]]
                 for angle in [a+i*(d-a)/24 for i in range(25)]])
def panel(c,k,points,t):
    layers(c,k,[points,[V(p)+V(t) for p in points]])
def disc(c,k,p,axis,r,w,n=32):
    rod(c,k,V(p)-axis*(w/2),V(p)+axis*(w/2),r,n)
def wheel(c,x,y,r,w,side):
    o=V((x,y,r))
    ring(c,'tyre',o,[(aa*w,bb*r) for aa,bb in [(-.39,.49),(-.47,.55),(-.49,.73),(-.47,.84),(-.38,.923),(-.22,.944),(.22,.944),(.38,.923),(.47,.84),(.49,.73),(.47,.55),(.39,.49)]],64)
    for m in [-1,1]:
        for i in range(23):
            phi=2*pi*(i+.24*m)/23
            # Tapered, swept paired lugs follow the crown of each tyre.
            strips=[]
            for yf,ang,rr in [(.005,-.095,.944),(.25,.013,.94),(.435,.077,.91),(.495,.099,.82)]:
                strips.append([o+V((R*r*cos(phi+ang+a),m*w*yf,R*r*sin(phi+ang+a))) for a,R in [(-.055,rr-.045),(.055,rr-.045),(.045,rr+.055),(-.045,rr+.055)]])
            layers(c,'lug',strips,.006)
        for rad in [.57,.8]:
            ring(c,'lug',o,[(m*w*u,r*(rad+v)) for u,v in [(.466,-.013),(.497,-.008),(.5,.003),(.467,.013)]])
    disc(c,'steel',o,Y,r*.51,w*.68,48)
    for m in [-1,1]:
        h=o+m*w*.355*Y
        disc(c,'silver',h,Y,r*.505,.045,48)
        ring(c,'white',o,[(m*w*u,r*v) for u,v in [(.31,.51),(.43,.521),(.461,.49),(.449,.45),(.401,.445),(.366,.395),(.3,.389)]])
        disc(c,'iron',h+Y*m*.024,Y,r*.333,.016,48)
        disc(c,'silver',h+Y*m*.04,Y,r*.278,.045,36)
        disc(c,'dark',h+Y*m*.076,Y,r*.139,.064)
        disc(c,'steel',h+Y*m*.111,Y,r*.111,.018)
        for j in range(10):
            p=V((cos(j*pi/5),0,sin(j*pi/5)))*r
            disc(c,'rub',h+p*.208+Y*m*.069,Y,r*.035,.015,10)
            disc(c,'chrome',h+p*.208+Y*m*.08,Y,r*.023,.021,6)
            disc(c,'navy',h+p*.368+Y*m*.012,Y,r*.037,.009,10)
for s in [-1,1]:
    wheel(320,-1.34,.99*s,.665,.48,s)
    wheel(340,1.28,.99*s,.94,.61,s)
    arc(477,'iron',-1.34,.99*s,.665,.737,.045,.51,.66,2.72)
    arc(477,'rub',-1.34,s*1.233,.665,.705,.06,.034,.66,2.72)
    arc(455,'paint',1.28,.99*s,.94,1.005,.075,.65,.49,2.79)
    arc(455,'dark',1.28,1.317*s,.94,.975,.052,.037,.49,2.79)
    box(455,'rub',(1.985,1.05*s,1.707),(.15,.44,.142),.032)
    box(455,'signal',(2.064,1.05*s,1.715),(.02,.406,.091),.01)
    box(455,'amber',(2.079,1.18*s,1.71),(.018,.087,.08))
    beam(477,'steel',(-1.34,.63*s,.67),(-1.34,.715*s,1.4),.074)
    beam(455,'iron',(1.28,.6*s,.97),(1.4,.685*s,1.96),.082)
# front axle, steering knuckles, transmission and PTO
rod(311,'iron',(-1.34,-.812,.665),(-1.34,.812,.665),.122,10)
disc(311,'steel',(-1.34,0,.665),X,.227,.407)
for s in [-1,1]:
    disc(311,'dark',(-1.34,.679*s,.665),Y,.188,.213)
    rod(311,'steel',(-1.34,.3*s,.665),(-1.34,.594*s,.665),.154,8,.12)
    rod(311,'iron',(-1.34,.615*s,.483),(-1.34,.657*s,.85),.071)
    rod(311,'chrome',(-1.61,.24*s,.661),(-1.61,.594*s,.661),.028)
    beam(311,'iron',(-1.34,.65*s,.661),(-1.61,.59*s,.661),.07)
    box(312,'navy',(-1.32,.326*s,.989),(1.92,.128,.233),.034)
    box(312,'steel',(-1.345,.227*s,.841),(.47,.114,.28),.021)
    box(101,'steel',(-.83,s*.35,1.124),(.65,.131,.149),.026)
    for i in range(10): disc(312,'silver',(-2.138+i*.18,.399*s,.99),Y,.026,.03,6)
disc(311,'steel',(-1.61,0,.661),Y,.061,.66)
box(312,'iron',(-2.208,0,.915),(.31,1.02,.24),.055)
for i in range(-5,6):
    box(312,'navy',(-2.363,i*.083,.92),(.225,.067,.259),.014)
for x1,x2,r,k in [(-1.17,-.77,.066,'iron'),(-.77,-.51,.056,'silver'),(-.51,.22,.07,'iron')]:
    rod(422,k,(x1,0,.65),(x2,0,.65),r,20)
for x in [-1.089,-.73,.105]:disc(422,'steel',(x,0,.65),X,.094,.094)
disc(211,'steel',(-.394,0,1.234),X,.326,.272,32)
for x in [-.5,-.455,-.363,-.29]:disc(211,'copper',(x,0,1.234),X,.342,.036)
box(371,'iron',(.122,0,1.102),(.824,.605,.637),.06)
for x in [-.23,-.07,.17,.39]:box(371,'steel',(x,0,1.117),(.041,.649,.682),.016)
box(421,'navy',(.274,0,.738),(.41,.44,.386),.053)
disc(421,'steel',(.133,0,.697),X,.147,.204)
# Schematic spur gear profiles with complementary numbers of teeth and phased mesh.
for z in [.985,1.24]:
    disc(372,'chrome',(.174,0,z),X,.043,1.05)
    for j in range(5):
        x=-.145+j*.15
        teeth=(20+5*j) if z>1 else (40-5*j)
        module=.0085
        pitch=module*teeth/2
        step=2*pi/teeth
        phase=pi/2 if z<1 else -pi/2+step/2
        outline=[]
        for i in range(teeth):
            for offset,depth in [(-.46,-1.22),(-.335,-1.22),(-.245,0),(-.13,1),(.13,1),(.245,0),(.335,-1.22),(.46,-1.22)]:
                a=phase+step*(i+offset)
                r=pitch+module*depth
                outline.append((r*cos(a),z+r*sin(a)))
        layers(372,'steel',[[(x+d,y,h) for y,h in outline] for d in [-.045,.045]])
        disc(372,'silver',(x,0,z),X,pitch*.77,.094,48)
        disc(372,'iron',(x,0,z),X,pitch*.69,.096,48)
        disc(372,'chrome',(x,0,z),X,.052,.117,24)
        if pitch>.104:
            for i in range(8):
                angle=i*pi/4
                disc(372,'navy',(x,.56*pitch*cos(angle),z+.56*pitch*sin(angle)),X,.076*pitch,.099,16)
line(212,'steel',[(-.34,-.276,1.223),(-.2,-.455,1.24),(.08,-.45,1.626)],.026)
box(212,'rub',(.08,-.45,1.63),(.139,.099,.04))
line(373,'iron',[(.14,.272,1.1),(.255,.41,1.32),(.416,.394,1.96)],.024)
box(373,'amber',(.416,.394,1.954),(.092,.09,.107),.027)
box(384,'iron',(1.143,0,.991),(1.2,.646,.698),.105)
for j in range(6):box(384,'steel',(.595+j*.202,0,1.028),(.034,.68,.67),.016)
disc(382,'steel',(1.28,0,.94),Y,.29,.46)
disc(382,'chrome',(1.28,-.135,.94),Y,.328,.08,36)
disc(382,'gold',(.847,0,.94),X,.102,.65)
disc(412,'iron',(1.9,0,.857),X,.162,.376)
disc(412,'chrome',(2.144,0,.857),X,.063,.22)
for j in range(6):
    a=j*pi/3
    box(412,'steel',(2.16,.065*cos(a),.857+.065*sin(a)),(.191,.021,.022))
for s,c in [(-1,391),(1,392)]:
    rod(c,'steel',(1.28,s*.3,.94),(1.28,s*.7,.94),.232,16,.17)
    disc(c,'navy',(1.28,.679*s,.94),Y,.27,.17)
    disc(c,'silver',(1.28,.802*s,.94),Y,.108,.26)
# Power unit with visible piping, belt drive and heat exchangers.
box(100,'dark',(-1.047,0,1.385),(.996,.537,.55),.056)
box(100,'iron',(-1.083,0,1.103),(.735,.457,.217),.037)
box(100,'steel',(-1.035,0,1.676),(1.048,.57,.13),.024)
box(100,'dark',(-1.035,0,1.765),(.98,.522,.08),.03)
for i in range(6):
    x=-1.447+i*.152
    for s in [-1,1]:
        line(100,'steel',[(x,.23*s,1.591),(x,.346*s,1.548),(x-.044,.352*s,1.346)],.045)
        rod(100,'silver',(x,.197*s,1.767),(x,.197*s,1.819),.025,6)
for j in [-1,1]:
    disc(100,'silver',(-1.346,.342*j,1.183),Z,.087,.255)
    disc(100,'steel',(-1.36,.342*j,1.293),Z,.091,.024)
    disc(101,'rub',(-.86,.344*j,1.016),Z,.104,.128)
disc(100,'iron',(-1.58,0,1.383),X,.135,.099)
box(131,'navy',(-1.913,0,1.437),(.181,.78,.727),.037)
for i in range(24):box(131,'steel',(-2.01,(i-11.5)*.031,1.435),(.023,.013,.633))
disc(131,'iron',(-1.747,0,1.388),X,.078,.175)
for i in range(8):
    a=pi*i/4
    box(131,'white',(-1.739,.162*cos(a),1.39+.162*sin(a)),(.048,.255,.083),.012,M.Rotation(a,3,'X')@M.Rotation(.39,3,'Y'))
box(132,'steel',(-1.913,0,1.055),(.289,.903,.089),.026)
disc(110,'navy',(-.781,.372,1.667),X,.129,.51)
line(110,'hose',[(-1.019,.372,1.667),(-1.246,.365,1.705),(-1.271,.17,1.751)],.061)
for x in [-.934,-.622]:disc(110,'silver',(x,.372,1.667),X,.136,.028)
line(220,'steel',[(-1.38,.31,1.36),(-.47,.32,1.359),(-.332,.537,1.57),(-.332,.537,2.66),(-.21,.537,2.726)],.064,18)
disc(220,'iron',(-.332,.537,2.012),Z,.102,1.002)
for z in [1.643,2.346]:disc(220,'silver',(-.332,.537,z),Z,.108,.042)
disc(220,'rub',(-.332,.537,2.48),Z,.071,.29)
line(503,'copper',[(-.13,-.39,.98),(-.425,-.45,.971),(-1.006,-.43,1.131),(-1.143,-.378,1.453),(-1.373,-.378,1.484)],.024)
disc(503,'gold',(-1.143,-.386,1.324),Z,.056,.172)
# Swept engine cowl, chamfered grille surround, DRLs and wraparound styling lines
def hood(x,w,b,t):
    return [(x,y,z) for y,z in [(-w*.84,b),(w*.84,b),(w,b+.1),(w,t-.15),(.80*w,t-.028),(.5*w,t),(-.5*w,t),(-.8*w,t-.028),(-w,t-.15),(-w,b+.1)]]
layers(471,'paint',[hood(-2.165,.409,1.091,1.73),hood(-2.003,.489,1.097,1.843),hood(-1.417,.506,1.097,1.932),hood(-.644,.492,1.083,1.971),hood(-.22,.435,1.106,1.953)],.019)
box(471,'rub',(-2.179,0,1.4),(.044,.782,.577),.022)
for i in range(13):box(471,'iron',(-2.205,0,1.155+.031*i),(.02,.675,.012))
for y in [-.257,0,.257]:box(471,'navy',(-2.218,y,1.336),(.02,.023,.378))
box(478,'navy',(-2.212,0,1.601),(.047,.801,.164),.021)
for s in [-1,1]:
    for j in range(3):
        disc(478,'chrome',(-2.24,(.143+j*.087)*s,1.605),X,.044,.032,16)
        disc(478,'led',(-2.259,(.143+j*.087)*s,1.605),X,.034,.017,16)
    beam(478,'led',(-2.241,.08*s,1.649),(-2.249,.378*s,1.674),.018,.027)
    beam(478,'led',(-2.249,.376*s,1.675),(-2.249,.392*s,1.548),.02,.025)
    panel(471,'navy',[(-1.897,.514*s,1.65),(-.763,.516*s,1.785),(-.502,.501*s,1.759),(-.67,.502*s,1.41),(-1.47,.516*s,1.434)],(0,.014*s,0))
    for i in range(13):
        x=-.71-i*.055
        beam(471,'steel',(x,.536*s,1.709-(i*.006)),(x-.088,.536*s,1.47),.015,.02)
    line(471,'stripe',[(-2.063,.481*s,1.665),(-1.408,.519*s,1.77),(-.684,.511*s,1.828),(-.366,.47*s,1.806)],.014,6)
    beam(471,'dark',(-.415,.476*s,1.254),(-.476,.511*s,1.756),.05)
    box(471,'light',(-.652,.53*s,1.336),(.371,.025,.045))
    beam(471,'light',(-1.886,.262*s,1.856),(-.721,.265*s,1.975),.026)
box(471,'silver',(-2.241,0,1.604),(.045,.11,.1),.019)
# Six-post cab, full interior, mirrors, handrails and access steps
box(451,'navy',(.573,0,1.378),(1.556,1.411,.168),.046)
for s in [-1,1]:
    lo=[(-.19,s*.685,1.441),(.95,s*.685,1.441),(1.539,s*.685,1.823)]
    hi=[(.112,s*.642,2.816),(.931,s*.645,2.816),(1.411,s*.64,2.816)]
    for p,q in zip(lo,hi):beam(451,'rub',p,q,.068,.069,.012)
    for j in [0,1]:
        panel(451,'glass',[lo[j],lo[j+1],hi[j+1],hi[j]],(0,.009*s,0))
    line(451,'iron',lo,.049)
    line(451,'rub',[(-.065,s*.684,1.989),(.95,s*.684,1.989),(1.46,s*.675,1.989)],.02)
    box(451,'silver',(.774,s*.71,2.018),(.202,.041,.035),.01)
    line(451,'rub',[(.12,.596*s,2.739),(.017,.921*s,2.758),(-.11,1.093*s,2.684),(-.11,1.093*s,2.448)],.024)
    box(451,'navy',(-.11,1.095*s,2.508),(.084,.152,.291),.033)
    box(451,'steel',(-.061,1.095*s,2.508),(.016,.119,.245),.008)
    line(451,'silver',[(-.16,.658*s,1.409),(-.215,.81*s,1.547),(-.056,.81*s,2.104),(.013,.665*s,2.19)],.019)
    for j in range(3):
        z=.634+j*.243
        y=(1.001-j*.087)*s
        box(451,'iron',(.009,y,z),(.459,.284,.064),.017)
        for i in range(5):box(451,'silver',(-.172+.091*i,y,z+.033),(.029,.223,.009))
    for x in [-.184,.198]:beam(451,'navy',(x,.94*s,.611),(x,.629*s,1.371),.057)
    box(451,'navy',(.735,.736*s,2.841),(1.328,.07,.068),.019)
panel(451,'glass',[(-.19,-.67,1.455),(-.19,.67,1.455),(.112,.628,2.787),(.112,-.628,2.787)],(.008,0,0))
panel(451,'glass',[(1.537,-.674,1.822),(1.537,.674,1.822),(1.416,.624,2.79),(1.416,-.624,2.79)],(.008,0,0))
line(451,'rub',[(.068,-.43,2.781),(-.044,.318,2.219)],.015)
line(451,'rub',[(.041,.248,2.69),(-.106,.363,1.986)],.015)
box(451,'navy',(.748,0,2.819),(1.616,1.562,.123),.049)
box(451,'white',(.747,0,2.919),(1.644,1.56,.131),.063)
box(451,'paint',(.824,0,2.99),(1.293,1.271,.061),.028)
for x in [-.062,1.551]:
    for y in [-.581,-.429,.429,.581]:
        disc(451,'rub',(x,y,2.825),X,.074,.078)
        disc(451,'led',(x+(-.04 if x<0 else .04),y,2.825),X,.051,.019)
disc(451,'iron',(1.206,-.607,3.03),Z,.074,.135)
disc(451,'amber',(1.206,-.607,3.137),Z,.069,.123)
box(441,'iron',(.809,0,1.653),(.384,.37,.384),.04)
box(441,'tyre',(.813,0,1.881),(.531,.488,.128),.049)
box(441,'tyre',(1.051,0,2.128),(.145,.501,.557),.058,M.Rotation(.12,3,'Y'))
box(441,'rub',(1.103,0,2.48),(.148,.329,.136),.048)
for s in [-1,1]:box(441,'iron',(.816,s*.28,2.045),(.389,.077,.084),.031)
box(487,'rub',(.082,0,1.933),(.216,.596,.208),.045)
box(487,'blue',(.198,0,1.967),(.014,.403,.107))
rod(400,'iron',(-.046,0,1.364),(.279,0,2.067),.039)
line(400,'rub',[(.283+.167*cos(i*pi/20),.186*sin(i*pi/20),2.07-.079*cos(i*pi/20)) for i in range(41)],.016)
for i in range(3):
    a=2*pi*i/3
    rod(400,'navy',(.283,0,2.07),(.283+.167*cos(a),.186*sin(a),2.07-.079*cos(a)),.017)
# Hydraulic circuits, rear lift gear, drawbar, wiring looms
box(540,'blue',(-.553,-.369,1.151),(.255,.232,.27),.024)
disc(540,'steel',(-.539,-.47,1.155),Y,.104,.163)
box(570,'steel',(1.474,0,1.469),(.41,.66,.23),.031)
box(551,'dark',(1.44,0,1.294),(.588,.728,.251),.042)
disc(551,'steel',(1.531,0,1.405),Y,.125,1.061)
for j in range(-2,3):
    box(570,'iron',(1.513,j*.118,1.489),(.387,.095,.235),.017)
    disc(570,'gold',(1.746,j*.118,1.511),X,.044,.145)
for s in [-1,1]:
    beam(551,'steel',(1.511,.479*s,1.409),(2.017,.498*s,1.284),.119,.119,.016)
    rod(551,'blue',(1.691,.4*s,.713),(1.838,.45*s,1.184),.073)
    rod(551,'silver',(1.838,.45*s,1.184),(1.897,.49*s,1.328),.041)
    rod(561,'steel',(2.017,.498*s,1.284),(2.165,.53*s,.564),.031)
    rod(561,'dark',(2.046,.51*s,1.122),(2.133,.53*s,.764),.057)
    beam(561,'iron',(1.506,.278*s,.716),(2.469,.609*s,.548),.099,.105,.015)
    disc(561,'steel',(2.47,.604*s,.548),Y,.088,.101)
    disc(561,'rub',(2.47,.604*s,.548),Y,.038,.116)
    beam(350,'steel',(1.738,.17*s,.729),(2.143,.162*s,.492),.074)
    line(402,'blue',[(-.04,.125*s,1.348),(-.21,.216*s,.736),(-.583,.306*s,.69),(-1.167,.326*s,.686),(-1.442,.291*s,.784),(-1.605,.247*s,.666)],.024)
    line(541,'red' if s<0 else 'blue',[(-.48,-.412,1.158),(-.28,-.398,1.02+.071*s),(.454,-.377,1.003+.07*s),(1.023,-.429,1.123+.066*s),(1.329,-.417,1.466+.068*s),(1.474,-.242,1.52+.061*s)],.025)
box(350,'iron',(2.092,0,.496),(.526,.328,.091),.026)
disc(350,'silver',(2.211,0,.521),Z,.061,.234)
rod(561,'steel',(1.79,0,1.314),(2.454,0,1.174),.046)
rod(561,'gold',(1.949,0,1.283),(2.328,0,1.203),.059)
box(481,'navy',(-.718,-.336,1.473),(.273,.081,.231),.023)
for j in range(3):
    line(481,'gold',[(-1.79+j*.32,-.351,1.729),(-1.499+j*.35,-.432,1.548),(-.739,-.425,1.414+j*.035),(-.386,-.461,1.191+j*.031)],.018)
line(482,'gold',[(-.386,-.461,1.211),(-.123,-.582,1.271),(.054,-.624,1.47),(.06,-.146,1.563),(.09,-.132,1.958)],.024)
line(482,'gold',[(.058,-.564,1.436),(.998,-.576,1.546),(1.592,-.589,1.722),(1.947,-1.044,1.738)],.02)
line(482,'gold',[(1.592,-.589,1.722),(1.644,.647,1.679),(1.947,1.044,1.738)],.02)
# Outside fasteners and roof details
for s in [-1,1]:
    for i in range(5):
        box(451,'dark',(.82,.19*s+.097*s*i,3.02),(.977,.048,.024),.011)
    box(451,'rub',(.31,.42*s,3.027),(.285,.365,.021),.01)
    for i in range(6):
        box(451,'iron',(.197+i*.046,.42*s,3.04),(.024,.336,.012),.005)
    line(451,'rub',[(1.049,.669*s,2.666),(1.029,.683*s,2.087)],.014)
    box(451,'navy',(-.065,.613*s,2.831),(.119,.362,.17),.043)
    for y in [.537,.678]:
        disc(451,'silver',(-.13,s*y,2.833),X,.053,.025)
        disc(451,'led',(-.147,s*y,2.833),X,.039,.012)
    # Engine compartment side covers, concealing harness runs in the whole vehicle.
    box(471,'dark',(-.568,.495*s,1.224),(.622,.183,.247),.04)
    box(471,'iron',(-.589,.597*s,1.216),(.477,.048,.136),.016)
    for j in range(6):
        box(471,'rub',(-.748+j*.063,.626*s,1.212),(.026,.007,.108))
    for i in range(8):
        a=i*pi/4
        disc(311,'silver',(-1.34+cos(a)*.127,.804*s,.665+sin(a)*.127),Y,.024,.045,6)
        disc(391 if s<0 else 392,'silver',(1.28+cos(a)*.21,.774*s,.94+sin(a)*.21),Y,.023,.039,6)
        disc(211,'chrome',(-.547,.264*cos(a),1.234+.264*sin(a)),X,.019,.07,6)
    for i in range(9):
        box(384,'iron',(.65+i*.119,.314*s,1.042),(.041,.045,.513),.008)
        disc(384,'silver',(.65+i*.119,.34*s,1.225),Y,.02,.02,6)
    for i in range(4):
        box(371,'navy',(-.205+i*.168,.307*s,1.102),(.045,.052,.504),.008)
        disc(371,'silver',(-.205+i*.168,.338*s,1.312),Y,.022,.021,6)
    for i in range(7):
        box(100,'steel',(-1.47+i*.141,s*.266,1.645),(.022,.046,.178))
    rod(551,'gold',(1.61,.325*s,1.32),(1.702,.428*s,1.19),.034)
    line(561,'iron',[(1.591,.372*s,.679),(1.961,.423*s,.461),(2.196,.522*s,.616)],.022)
disc(311,'navy',(-1.34,0,.665),X,.236,.047,24)
disc(311,'dark',(-1.563,0,.665),X,.195,.062,24)
disc(311,'steel',(-1.595,0,.665),X,.089,.025,24)
for i in range(10):
    a=i*pi/5
    disc(311,'silver',(-1.598,.154*cos(a),.665+.154*sin(a)),X,.019,.023,6)
for x in [-.92,-.25]:
    for i in range(4):
        disc(422,'steel',(x+.026*i,0,.65),X,.074,.016)
disc(211,'iron',(-.542,0,1.234),X,.183,.049,32)
disc(211,'silver',(-.564,0,1.234),X,.128,.047,32)
disc(211,'navy',(-.588,0,1.234),X,.071,.031,24)
for x in [-.213,.077,.377]:
    for z in [.985,1.24]:
        disc(372,'copper',(x,0,z),X,.062,.029,16)
for y in [-.315,.315]:
    for i in range(13):
        box(471,'dark',(-1.226+.035*i,y,1.943+.0027*i),(.019,.154,.012),.003)

# Name the assemblies for picking and use separately editable meshes by finish.
groups={}
for (c,k),(v,f,smooth) in sorted(pieces.items()):
    if c not in groups:
        obj=bpy.data.objects.new('TA_'+c,None)
        obj['assembly']=c
        scene.collection.objects.link(obj)
        obj.empty_display_size=.035
        groups[c]=obj
    me=bpy.data.meshes.new(c+'_'+k)
    me.from_pydata(v,[],f)
    me.validate()
    me.update()
    bm=bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    for face,s in zip(me.polygons,smooth):face.use_smooth=s
    ob=bpy.data.objects.new(c+'_'+k,me)
    scene.collection.objects.link(ob)
    ob.parent=groups[c]
    ob.data.materials.append(materials[k])
# Short-range corner occlusion stored in glTF vertex colors; independent of viewer lighting.
from mathutils.bvhtree import BVHTree
vs,fs=[],[]
for obj in scene.objects:
    if obj.type!='MESH' or obj.name.endswith('glass'): continue
    base=len(vs)
    vs.extend(v.co.copy() for v in obj.data.vertices)
    fs.extend(tuple(base+i for i in f.vertices) for f in obj.data.polygons)
tree=BVHTree.FromPolygons(vs,fs)
directions=[V((cos(i*2.39996)*(1-(i/18-.975)**2)**.5,sin(i*2.39996)*(1-(i/18-.975)**2)**.5,i/18-.975)) for i in range(36)]
for obj in scene.objects:
    if obj.type!='MESH' or obj.name.endswith(('glass','led')): continue
    me=obj.data
    colors=me.color_attributes.new(name='Cavity',type='FLOAT_COLOR',domain='POINT')
    me.color_attributes.active_color=colors
    for pt in me.vertices:
        n=pt.normal
        start=pt.co+n*.006
        shadow=total=0
        for d in directions:
            power=n.dot(d)
            if power<=.04:continue
            total+=power
            hit=tree.ray_cast(start,d,.215)[3]
            if hit is not None:shadow+=power*(1-hit/.215)
        ao=max(.32,1-shadow/(.001+total)*.83)
        colors.data[pt.index].color=(ao,ao,ao,1)

assert len(groups)==40,len(groups)
print('Assembly count:',len(groups),'Surface batches:',len(pieces))
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.region_3d.view_distance=7.7
        space.region_3d.view_location=(0,0,1.43)
        space.region_3d.view_rotation=V((4,7,-2.9)).to_track_quat('-Z','Y')
        space.shading.color_type='MATERIAL'
        space.shading.show_cavity=True
        space.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'work/TA-40.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/'assets/tractor.glb'),export_format='GLB',export_extras=True,
    export_vertex_color='ACTIVE',export_texcoords=False,export_animations=False,export_cameras=False,export_lights=False)
