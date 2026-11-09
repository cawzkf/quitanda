% prisma-template.cls
% Visual do documento "MVP Prisma" (Tecnologia Bancária, ECP6NA): capa com faixa marrom,
% títulos em Helvetica marrom, corpo em Computer Modern, cabeçalho cinza com fio rosado.
\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{prisma-template}[2026/11/09 Template do documento de arquitetura (Prisma)]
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

% ---------------------------------------------------------------- cores
\RequirePackage[table]{xcolor}
\definecolor{marrom}{HTML}{6E2E1F}
\definecolor{verde}{HTML}{2E5E4E}
\definecolor{terracota}{HTML}{BF836A}
\definecolor{fio}{HTML}{CCB6B1}
\definecolor{cinza}{HTML}{787878}
\definecolor{grafite}{HTML}{404040}
\definecolor{areia}{HTML}{F4F1EE}
\definecolor{menta}{HTML}{EAEFED}
\definecolor{rosado}{HTML}{F7F0ED}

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
\RequirePackage[font=sf,labelfont={bf,color=marrom},labelsep=colon,justification=centering,skip=6pt]{caption}
\RequirePackage[hidelinks]{hyperref}
\RequirePackage{xurl}

\setlist{itemsep=0.25em,topsep=0.3em}
\renewcommand{\arraystretch}{1.12}

% ---------------------------------------------------------------- títulos
\titleformat{\section}{\sffamily\bfseries\large\color{marrom}}{\thesection}{0.6em}{}
\titleformat{\subsection}{\sffamily\bfseries\normalsize\color{marrom}}{\thesubsection}{0.6em}{}
\titleformat{\subsubsection}{\sffamily\bfseries\normalsize\color{marrom}}{\thesubsubsection}{0.6em}{}
\titlespacing*{\section}{0pt}{1.4em}{0.7em}
\titlespacing*{\subsection}{0pt}{1.2em}{0.5em}
\titlespacing*{\subsubsection}{0pt}{1em}{0.4em}

% ---------------------------------------------------------------- dados da capa
\newcommand{\prisma@area}{TECNOLOGIA\\BANCÁRIA}
\newcommand{\prisma@tipo}{}
\newcommand{\prisma@titulo}{}
\newcommand{\prisma@subtitulo}{}
\newcommand{\prisma@versao}{}
\newcommand{\prisma@data}{}
\newcommand{\prisma@campos}{}
\newcommand{\prisma@cabesq}{}
\newcommand{\prisma@cabdir}{}
\newcommand{\area}[1]{\renewcommand{\prisma@area}{#1}}
\newcommand{\tipodocumento}[1]{\renewcommand{\prisma@tipo}{#1}}
\newcommand{\titulo}[1]{\renewcommand{\prisma@titulo}{#1}}
\newcommand{\subtitulo}[1]{\renewcommand{\prisma@subtitulo}{#1}}
\newcommand{\versao}[1]{\renewcommand{\prisma@versao}{#1}}
\newcommand{\datacapa}[1]{\renewcommand{\prisma@data}{#1}}
\newcommand{\cabecalho}[2]{\renewcommand{\prisma@cabesq}{#1}\renewcommand{\prisma@cabdir}{#2}}
% \campo{RÓTULO}{valor}: linha do bloco de identificação da capa.
\newcommand{\campo}[2]{\g@addto@macro\prisma@campos{%
  \textcolor{marrom}{\bfseries #1} & #2 \\[5pt]}}

% ---------------------------------------------------------------- capa
\newcommand{\capa}{%
  \begin{titlepage}
  \thispagestyle{empty}
  \begin{tikzpicture}[remember picture,overlay,x=1pt,y=-1pt,shift={(current page.north west)}]
    \fill[marrom] (0,0) rectangle (102,842);
    \fill[verde] (102,0) rectangle (106.3,842);
    \draw[white,opacity=0.35,line width=0.5pt]
      (34,113.4) -- (73.7,175.7) -- (28.3,238.1) -- (68,300.5) -- (36.8,362.8)
      -- (79.4,425.2) -- (31.2,487.6) -- (65.2,549.9) -- (39.7,612.3);
    \foreach \x/\y in {34/113.4,73.7/175.7,28.3/238.1,68/300.5,36.8/362.8,79.4/425.2,31.2/487.6,65.2/549.9,39.7/612.3}
      \fill[white,opacity=0.45] (\x,\y) circle (2.25);
    \node[anchor=north west,inner sep=0,text=white,font=\sffamily\bfseries\fontsize{10}{12}\selectfont,align=left]
      at (24,46) {\prisma@area};
    \node[anchor=south west,inner sep=0,text=white,font=\sffamily\fontsize{8}{10}\selectfont]
      at (24,807) {\prisma@data};
    \node[anchor=north west,inner sep=0,text=cinza,font=\sffamily\fontsize{9}{11}\selectfont]
      at (145,301) {\MakeUppercase{\prisma@tipo}};
    \node[anchor=north west,inner sep=0,text=marrom,font=\sffamily\bfseries\fontsize{30}{34}\selectfont]
      at (145,334) {\prisma@titulo};
    \node[anchor=north west,inner sep=0,text=grafite,font=\sffamily\fontsize{12}{15}\selectfont]
      at (145,368) {\prisma@subtitulo};
    \fill[verde] (145,409) rectangle (207,410.4);
    \node[anchor=north west,inner sep=0,text=cinza,font=\sffamily\fontsize{10}{12}\selectfont]
      at (145,429) {\prisma@versao};
    \node[anchor=north west,inner sep=0,font=\sffamily\fontsize{8}{10}\selectfont]
      at (145,580) {\begin{tabular}{@{}p{75pt}@{}l@{}}\prisma@campos\end{tabular}};
  \end{tikzpicture}
  \end{titlepage}
  \setcounter{page}{1}}

% ---------------------------------------------------------------- cabeçalho e rodapé
\fancypagestyle{prisma}{%
  \fancyhf{}%
  \fancyhead[L]{\raisebox{9pt}[0pt][0pt]{\sffamily\fontsize{8}{10}\selectfont\color{cinza}\prisma@cabesq}}%
  \fancyhead[R]{\raisebox{9pt}[0pt][0pt]{\sffamily\fontsize{8}{10}\selectfont\color{cinza}\prisma@cabdir}}%
  \fancyfoot[C]{\sffamily\fontsize{8}{10}\selectfont\color{cinza}\thepage}%
  \renewcommand{\headrule}{{\color{fio}\hrule height 0.4pt}}%
  \renewcommand{\footrulewidth}{0pt}}
\pagestyle{prisma}
\fancypagestyle{plain}{\pagestyle{prisma}}

% ---------------------------------------------------------------- tabelas
% Cabeçalho de tabela em Helvetica negrito; corpo em Computer Modern 10 pt.
\newcommand{\cab}[1]{\sffamily\bfseries #1}
\newcolumntype{L}[1]{p{#1}}
\newcolumntype{Y}{X}
% R{largura}: coluna alinhada à esquerda, para código e caminhos.
\newcolumntype{R}[1]{>{\raggedright\arraybackslash}p{#1}}

% ---------------------------------------------------------------- caixa de destaque
% \begin{destaque}{Título} ... \end{destaque}: faixa marrom com título branco.
\newtcolorbox{destaque}[1]{enhanced,breakable,colback=areia,colframe=marrom,
  boxrule=0.5pt,arc=1pt,left=7pt,right=7pt,top=5pt,bottom=5pt,
  title={#1},fonttitle=\sffamily\bfseries\small,coltitle=white,colbacktitle=marrom,
  toptitle=1.5pt,bottomtitle=1.5pt,before skip=8pt,after skip=10pt}

% ---------------------------------------------------------------- caso de teste
\newcommand{\prisma@rot}[1]{\textcolor{marrom}{\sffamily\bfseries #1}}
% \casoqa{ID}{título}{pré-condições}{passos com \item}{resultado}{como verificar}{dados}
\newcommand{\casoqa}[7]{%
\begin{tcolorbox}[enhanced,breakable,colback=white,colframe=marrom,boxrule=0.5pt,arc=1pt,
  left=7pt,right=7pt,top=4pt,bottom=4pt,title={#1\quad #2},fonttitle=\sffamily\bfseries\small,
  coltitle=white,colbacktitle=marrom,toptitle=1.5pt,bottomtitle=1.5pt,before skip=6pt,after skip=8pt]
\small\setlength{\parskip}{0pt}
\begin{tabularx}{\linewidth}{@{}>{\raggedright\arraybackslash}p{3.2cm}>{\raggedright\arraybackslash}X@{}}
\prisma@rot{Pré-condições} & #3 \\[2pt]
\prisma@rot{Passos} & \begin{minipage}[t]{\linewidth}\begin{enumerate}[leftmargin=1.3em,nosep,before=\vspace{-0.62\baselineskip},after=\vspace{0.45em}]#4\end{enumerate}\end{minipage} \\[2pt]
\prisma@rot{Resultado esperado} & #5 \\[2pt]
\prisma@rot{Como verificar} & #6 \\[2pt]
\prisma@rot{Dados de teste} & #7 \\
\end{tabularx}
\end{tcolorbox}}

% \inputtable{arquivo}: linhas geradas dentro de um tabular.
\newcommand{\inputtable}[1]{\@@input #1 }

\endinput
