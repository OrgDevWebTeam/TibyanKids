"""The Python functions that are long, have no note or a long one, and the long comments."""
import ast,glob,sys
files=[f for a in("ai","voice","translate") for d in("app","scripts","tests") for f in glob.glob(f"services/{a}/{d}/**/*.py",recursive=True)]
for f in files:
    src=open(f,encoding="utf-8").read(); L=src.split("\n"); t=ast.parse(src); f=f.replace("\\","/")
    for n in ast.walk(t):
        if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef)):
            d=ast.get_docstring(n); size=n.end_lineno-n.lineno+1
            if size>40 and not isinstance(n,ast.ClassDef): print("long",f,n.name,size)
            if not d and "/tests/" not in f: print("no note",f,n.name)
            if d and "\n" in d: print("long note",f,n.name,len(d.split("\n")))
    run=0
    for i,l in enumerate(L+[""]):
        if l.strip().startswith("#"): run+=1
        else:
            if run>1: print("comment",f,i-run+1,run)
            run=0
    if max(map(len,L))>110: print("wide",f)
