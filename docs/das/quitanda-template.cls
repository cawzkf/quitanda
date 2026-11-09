% quitanda-template.cls
% Identidade visual do Quitanda sobre a estrutura do documento do MVP Prisma: capa com faixa verde,
% títulos em Helvetica verde, acentos em laranja, corpo em Computer Modern, logo na capa e no cabeçalho.
\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{quitanda-template}[2026/11/09 Template de documentos do Quitanda]
\LoadClass[11pt,a4paper]{article}

% ---------------------------------------------------------------- fontes e idioma
\RequirePackage[utf8]{inputenc}
\RequirePackage[T1]{fontenc}
\RequirePackage[brazilian]{babel}
\RequirePackage{lmodern}
\RequirePackage[scaled=1]{helvet}
\RequirePackage{microtype}

% ---------------------------------------------------------------- página
\RequirePackage[a4paper,left=24mm,right=24mm,top=27mm,bottom=27mm,headheight=14pt,headsep=8mm,footskip=12mm]{geometry}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0.55em}
\setlength{\emergencystretch}{3em}

% ---------------------------------------------------------------- cores (tokens do app)
\RequirePackage[table]{xcolor}
\definecolor{qverde}{HTML}{2E7D4F}
\definecolor{qverdeescuro}{HTML}{1F5736}
\definecolor{qverdetexto}{HTML}{23653F}
\definecolor{qverdesuave}{HTML}{E2F1E7}
\definecolor{qlaranja}{HTML}{D9661F}
\definecolor{qlaranjaforte}{HTML}{B5520F}
\definecolor{qlaranjasuave}{HTML}{FCEADB}
\definecolor{qtexto}{HTML}{1C1F1A}
\definecolor{qtextosec}{HTML}{666B61}
\definecolor{qborda}{HTML}{E2E4DC}
\definecolor{qfundo}{HTML}{F6F6F2}

% ---------------------------------------------------------------- pacotes de conteúdo
\RequirePackage{graphicx}
\RequirePackage{booktabs}
\RequirePackage{tabularx}
\RequirePackage{longtable}
\RequirePackage{array}
\RequirePackage{float}
\RequirePackage{enumitem}
\RequirePackage{amssymb}
\RequirePackage{etoolbox}
\RequirePackage[most]{tcolorbox}
\RequirePackage{tikz}
\usetikzlibrary{positioning,arrows.meta,calc}
\RequirePackage{pgfplots}
\pgfplotsset{compat=1.18}
\RequirePackage{titlesec}
\RequirePackage{fancyhdr}
\RequirePackage[font=sf,labelfont={bf,color=qlaranjaforte},labelsep=colon,justification=centering,skip=6pt]{caption}
\RequirePackage[hidelinks]{hyperref}
\RequirePackage{xurl}

\setlist{itemsep=0.25em,topsep=0.3em}
\setlist[itemize]{label=\textcolor{qlaranja}{\textbullet}}
\renewcommand{\arraystretch}{1.12}
\arrayrulecolor{qtextosec}
\AtBeginDocument{\color{qtexto}}

% ---------------------------------------------------------------- títulos
\titleformat{\section}{\sffamily\bfseries\large\color{qverdetexto}}{\thesection}{0.6em}{}
\titleformat{\subsection}{\sffamily\bfseries\normalsize\color{qverdetexto}}{\thesubsection}{0.6em}{}
\titleformat{\subsubsection}{\sffamily\bfseries\normalsize\color{qverdetexto}}{\thesubsubsection}{0.6em}{}
\titlespacing*{\section}{0pt}{1.4em}{0.7em}
\titlespacing*{\subsection}{0pt}{1.2em}{0.5em}
\titlespacing*{\subsubsection}{0pt}{1em}{0.4em}

% ---------------------------------------------------------------- dados da capa
\newcommand{\q@area}{TECNOLOGIA\\BANCÁRIA}
\newcommand{\q@tipo}{}
\newcommand{\q@titulo}{}
\newcommand{\q@subtitulo}{}
\newcommand{\q@versao}{}
\newcommand{\q@data}{}
\newcommand{\q@campos}{}
\newcommand{\q@cabesq}{}
\newcommand{\q@cabdir}{}
\newcommand{\q@sigilo}{}
\newcommand{\q@logo}{marca/logo.pdf}
\newcommand{\area}[1]{\renewcommand{\q@area}{#1}}
\newcommand{\tipodocumento}[1]{\renewcommand{\q@tipo}{#1}}
\newcommand{\titulo}[1]{\renewcommand{\q@titulo}{#1}}
\newcommand{\subtitulo}[1]{\renewcommand{\q@subtitulo}{#1}}
\newcommand{\versao}[1]{\renewcommand{\q@versao}{#1}}
\newcommand{\datacapa}[1]{\renewcommand{\q@data}{#1}}
\newcommand{\cabecalho}[2]{\renewcommand{\q@cabesq}{#1}\renewcommand{\q@cabdir}{#2}}
\newcommand{\logo}[1]{\renewcommand{\q@logo}{#1}}
% \sigilo{texto}: marcação de confidencialidade na capa e no cabeçalho (vazio = documento externo).
\newcommand{\sigilo}[1]{\renewcommand{\q@sigilo}{#1}}
% \campo{RÓTULO}{valor}: linha do bloco de identificação da capa.
\newcommand{\campo}[2]{\g@addto@macro\q@campos{%
  \textcolor{qlaranjaforte}{\bfseries #1} & #2 \\[5pt]}}

% ---------------------------------------------------------------- capa
\newcommand{\capa}{%
  \begin{titlepage}
  \thispagestyle{empty}
  \begin{tikzpicture}[remember picture,overlay,x=1pt,y=-1pt,shift={(current page.north west)}]
    \fill[qverde] (0,0) rectangle (102,842);
    \fill[qlaranja] (102,0) rectangle (106.3,842);
    \draw[white,opacity=0.35,line width=0.5pt]
      (34,113.4) -- (73.7,175.7) -- (28.3,238.1) -- (68,300.5) -- (36.8,362.8)
      -- (79.4,425.2) -- (31.2,487.6) -- (65.2,549.9) -- (39.7,612.3);
    \foreach \x/\y in {34/113.4,73.7/175.7,28.3/238.1,68/300.5,36.8/362.8,79.4/425.2,31.2/487.6,65.2/549.9,39.7/612.3}
      \fill[white,opacity=0.5] (\x,\y) circle (2.25);
    \node[anchor=north west,inner sep=0,text=white,font=\sffamily\bfseries\fontsize{10}{12}\selectfont,align=left]
      at (24,46) {\q@area};
    \node[anchor=south west,inner sep=0,text=white,font=\sffamily\fontsize{8}{10}\selectfont]
      at (24,807) {\q@data};
    \node[anchor=south west,inner sep=0] at (145,282) {\includegraphics[height=46pt]{\q@logo}};
    \ifdefempty{\q@sigilo}{}{%
      \node[anchor=south east,inner sep=4pt,fill=qlaranjasuave,draw=qlaranja,line width=0.6pt,
        text=qlaranjaforte,font=\sffamily\bfseries\fontsize{9}{11}\selectfont] at (527,282) {\MakeUppercase{\q@sigilo}};}
    \node[anchor=north west,inner sep=0,text=qtextosec,font=\sffamily\fontsize{9}{11}\selectfont]
      at (145,301) {\MakeUppercase{\q@tipo}};
    \node[anchor=north west,inner sep=0,text=qverdeescuro,font=\sffamily\bfseries\fontsize{30}{34}\selectfont,text width=380pt,align=left]
      at (145,334) {\q@titulo};
    \node[anchor=north west,inner sep=0,text=qtexto,font=\sffamily\fontsize{12}{15}\selectfont,text width=380pt,align=left]
      at (145,370) {\q@subtitulo};
    \fill[qlaranja] (145,409) rectangle (207,410.4);
    \node[anchor=north west,inner sep=0,text=qtextosec,font=\sffamily\fontsize{10}{12}\selectfont]
      at (145,429) {\q@versao};
    \node[anchor=north west,inner sep=0,font=\sffamily\fontsize{8}{10}\selectfont,text=qtexto]
      at (145,580) {\begin{tabular}{@{}p{75pt}@{}l@{}}\q@campos\end{tabular}};
  \end{tikzpicture}
  \end{titlepage}
  \setcounter{page}{1}}

% ---------------------------------------------------------------- cabeçalho e rodapé
\newcommand{\q@cabfonte}{\sffamily\fontsize{8}{10}\selectfont}
\fancypagestyle{quitanda}{%
  \fancyhf{}%
  \fancyhead[L]{\raisebox{9pt}[0pt][0pt]{\raisebox{-2.2pt}{\includegraphics[height=9pt]{\q@logo}}\hspace{5pt}\q@cabfonte\color{qtextosec}\q@cabesq}}%
  \fancyhead[C]{\raisebox{9pt}[0pt][0pt]{\q@cabfonte\bfseries\color{qlaranjaforte}\q@sigilo}}%
  \fancyhead[R]{\raisebox{9pt}[0pt][0pt]{\q@cabfonte\color{qtextosec}\q@cabdir}}%
  \fancyfoot[C]{\q@cabfonte\color{qtextosec}\thepage}%
  \renewcommand{\headrule}{{\color{qlaranja}\hrule height 0.4pt}}%
  \renewcommand{\footrulewidth}{0pt}}
\pagestyle{quitanda}
\fancypagestyle{plain}{\pagestyle{quitanda}}

% ---------------------------------------------------------------- tabelas
% Cabeçalho de tabela em Helvetica negrito; corpo em Computer Modern 10 pt.
\newcommand{\cab}[1]{\sffamily\bfseries\color{qverdeescuro}#1}
\newcolumntype{L}[1]{p{#1}}
\newcolumntype{Y}{X}
% R{largura}: coluna alinhada à esquerda, para código e caminhos.
\newcolumntype{R}[1]{>{\raggedright\arraybackslash}p{#1}}

% ---------------------------------------------------------------- caixa de destaque
% \begin{destaque}{Título} ... \end{destaque}: faixa verde com título branco, fundo verde suave.
\newtcolorbox{destaque}[1]{enhanced,breakable,colback=qverdesuave,colframe=qverde,
  boxrule=0.5pt,arc=1pt,left=7pt,right=7pt,top=5pt,bottom=5pt,
  title={#1},fonttitle=\sffamily\bfseries\small,coltitle=white,colbacktitle=qverde,
  toptitle=1.5pt,bottomtitle=1.5pt,before skip=8pt,after skip=10pt}
% \begin{alerta}{Título} ... \end{alerta}: mesma caixa com acento laranja.
\newtcolorbox{alerta}[1]{enhanced,breakable,colback=qlaranjasuave,colframe=qlaranja,
  boxrule=0.5pt,arc=1pt,left=7pt,right=7pt,top=5pt,bottom=5pt,
  title={#1},fonttitle=\sffamily\bfseries\small,coltitle=white,colbacktitle=qlaranjaforte,
  toptitle=1.5pt,bottomtitle=1.5pt,before skip=8pt,after skip=10pt}

% ---------------------------------------------------------------- caso de teste
\newcommand{\q@rot}[1]{\textcolor{qverdetexto}{\sffamily\bfseries #1}}
% \casoqa{ID}{título}{pré-condições}{passos com \item}{resultado}{como verificar}{dados}
\newcommand{\casoqa}[7]{%
\begin{tcolorbox}[enhanced,breakable,colback=white,colframe=qverde,boxrule=0.5pt,arc=1pt,
  left=7pt,right=7pt,top=4pt,bottom=4pt,title={#1\quad #2},fonttitle=\sffamily\bfseries\small,
  coltitle=white,colbacktitle=qverde,toptitle=1.5pt,bottomtitle=1.5pt,before skip=6pt,after skip=8pt]
\small\setlength{\parskip}{0pt}
\begin{tabularx}{\linewidth}{@{}>{\raggedright\arraybackslash}p{3.2cm}>{\raggedright\arraybackslash}X@{}}
\q@rot{Pré-condições} & #3 \\[2pt]
\q@rot{Passos} & \begin{minipage}[t]{\linewidth}\begin{enumerate}[leftmargin=1.3em,nosep,before=\vspace{-0.62\baselineskip},after=\vspace{0.45em}]#4\end{enumerate}\end{minipage} \\[2pt]
\q@rot{Resultado esperado} & #5 \\[2pt]
\q@rot{Como verificar} & #6 \\[2pt]
\q@rot{Dados de teste} & #7 \\
\end{tabularx}
\end{tcolorbox}}

% \inputtable{arquivo}: linhas geradas dentro de um tabular.
\newcommand{\inputtable}[1]{\@@input #1 }

\endinput
