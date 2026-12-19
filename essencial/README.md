# FrotaManager Essencial

Versão enxuta do FrotaManager FNI só com **Preventivas, Ordens de Serviço, Abastecimentos e Empréstimos**,
usando o mesmo banco Supabase (tenant `oficinafni`), o mesmo login e as mesmas permissões.

- `index.html` é gerado a partir do `index.html` da raiz: `python3 essencial/gerar_enxuto.py index.html essencial/index.html`
- Publicado na Vercel com Root Directory = `essencial` (site estático, sem build).
- Esta branch não altera a `main` nem o site industriafni.netlify.app.
