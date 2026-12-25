# Builds hubweb/fooddata.js from USDA SR Legacy (public domain), as packaged by Ronyol012/Food-Full-Data-Base (CC BY 4.0).
import json
B='fooddata/Food-Full-Data-Base/data/'
F=['energia_kcal','proteina_g','carbohidratos_g','grasas_g','fibra_g','azucares_g','grasa_saturada_g','grasa_monoinsaturada_g','grasa_poliinsaturada_g','grasa_trans_g','colesterol_mg','sodio_mg','potasio_mg','calcio_mg','hierro_mg','magnesio_mg','fosforo_mg','zinc_mg','vitamina_a_ug','vitamina_c_mg','vitamina_d_ug','vitamina_e_mg','vitamina_k_ug','vitamina_b12_ug','folato_ug','alcohol_g','cafeina_mg','agua_g']
rows=[]
for f in ['alimentos.json','extendido.json']:
    for x in json.load(open(B+f))['alimentos']:
        if x.get('energia_kcal') is None: continue
        v=[x.get(k) for k in F]
        while v and v[-1] is None: v.pop()
        p=[[(('' if q['cantidad']==1 else f"{q['cantidad']:g} ")+q['medida_en']), q['gramos']] for q in x.get('porciones',[]) if q.get('medida_en') and q.get('gramos')][:6]
        rows.append([x['descripcion_usda'], 1 if x.get('basico') else 0, v, p])
s='// Food library: USDA FoodData Central, SR Legacy (public domain), packaged by github.com/Ronyol012/Food-Full-Data-Base (CC BY 4.0). Values per 100 g.\n'
s+='window.FOODDB='+json.dumps(rows,separators=(',',':'),ensure_ascii=False)+';\n'
open('hubweb/fooddata.js','w').write(s); print(len(rows),len(s))
