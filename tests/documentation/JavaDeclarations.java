import com.sun.source.doctree.DocCommentTree;
import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.MethodTree;
import com.sun.source.util.DocTrees;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePathScanner;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;

/** Parse Java declarations using the host JDK; no Android classes are loaded or compiled. */
public final class JavaDeclarations {
  /** Prevent construction of this command-line syntax scanner. */
  private JavaDeclarations() {}

  /**
   * Read a repository root and newline-separated relative Java paths.
   * Emit tab-separated path, line, name, SHA-256 and Javadoc presence.
   * Parse errors fail the check rather than silently skipping declarations.
   *
   * @param args Single repository root argument.
   * @throws Exception On parser, I/O or digest failure.
   */
  public static void main(String[] args) throws Exception {
    Path root = Path.of(args[0]).toAbsolutePath().normalize();
    List<Path> paths = new ArrayList<>();
    try (BufferedReader input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
      String line;
      while ((line = input.readLine()) != null) {
        if (!line.isEmpty()) paths.add(root.resolve(line));
      }
    }
    if (paths.isEmpty()) return;
    JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
    DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
    try (StandardJavaFileManager manager = compiler.getStandardFileManager(diagnostics, null, StandardCharsets.UTF_8)) {
      JavacTask task = (JavacTask) compiler.getTask(
          null, manager, diagnostics, List.of("-proc:none"), null,
          manager.getJavaFileObjectsFromPaths(paths));
      Iterable<? extends CompilationUnitTree> units = task.parse();
      for (Diagnostic<? extends JavaFileObject> diagnostic : diagnostics.getDiagnostics()) {
        if (diagnostic.getKind() == Diagnostic.Kind.ERROR) {
          throw new IllegalArgumentException(diagnostic.toString());
        }
      }
      DocTrees docs = DocTrees.instance(task);
      SourcePositions positions = docs.getSourcePositions();
      for (CompilationUnitTree unit : units) {
        Path file = Path.of(unit.getSourceFile().toUri());
        String source = Files.readString(file);
        String relative = root.relativize(file).toString();
        new TreePathScanner<Void, Void>() {
          /** Record each explicit method or constructor, including overrides and abstract methods. */
          @Override
          public Void visitMethod(MethodTree method, Void unused) {
            long start = positions.getStartPosition(unit, method);
            long end = positions.getEndPosition(unit, method);
            if (start < 0 || end < start) throw new IllegalArgumentException("Invalid declaration position: " + relative);
            DocCommentTree doc = docs.getDocCommentTree(getCurrentPath());
            boolean documented = doc != null && !doc.toString().isBlank();
            System.out.printf("%s\t%d\t%s\t%s\t%b%n", relative,
                unit.getLineMap().getLineNumber(start), method.getName(),
                digest(source.substring((int) start, (int) end)), documented);
            return super.visitMethod(method, unused);
          }
        }.scan(unit, null);
      }
    }
  }

  /** Hash the exact declaration source independently of its line number. */
  private static String digest(String value) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException failure) {
      throw new IllegalStateException(failure);
    }
  }
}
